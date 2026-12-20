import { request as httpRequest } from 'node:http';
import { Agent, request as httpsRequest } from 'node:https';
import { checkServerIdentity, connect as tlsConnect } from 'node:tls';
import {
  checkedModuleApiPolicy,
  MODULEAPI_ENDPOINT,
  moduleApiConfigurationError,
  type ModuleApiPolicy,
} from './moduleapi-policy.js';
import type { ModuleApiGuardedTransport } from './moduleapi-provider.js';
import {
  diagnose,
  diagnostic,
  stoppedDiagnostic,
  type FailurePhase,
  type FailureReason,
} from './provider-diagnostic.js';
import { diagnoseOpenAiHttp as diagnoseModuleApiHttp } from './openai-http-diagnostic.js';

const HOST = 'moduleapi.pro';
const PATH = '/v1/chat/completions';
const GATEWAY = Object.freeze({ host: 'moduleapi-egress', port: 8080 });
// The gateway allows sequential 5 s DNS and 5 s TCP phases before CONNECT
// succeeds. Neither setup phase extends the original request deadline.
const CONNECT_TIMEOUT_MS = 12_000;
const TLS_TIMEOUT_MS = 15_000;
const MAX_CONCURRENT = 8;
// One slot per operation, including a replacement for a stalled, unauthenticated tunnel.
let active = 0;
const unavailable = (phase: FailurePhase, reason: FailureReason) =>
  diagnose(new Error('ModuleAPI transport unavailable'), phase, reason);

// Trusted server composition only. No fetch callable, arbitrary gateway, env endpoint,
// ambient proxy, shared OpenRouter agent or direct-network fallback is exposed.
export function makeModuleApiTransport(
  policy: ModuleApiPolicy,
  maxConcurrent: number,
): ModuleApiGuardedTransport {
  checkedModuleApiPolicy(policy);

  // Keep the wire destination independent of accidental policy endpoint drift.
  if (String(MODULEAPI_ENDPOINT) !== `https://${HOST}${PATH}`) {
    throw moduleApiConfigurationError();
  }

  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > MAX_CONCURRENT) {
    throw moduleApiConfigurationError();
  }

  let localActive = 0;

  return Object.freeze({
    async sendGuarded(endpoint, init, guard): Promise<Response> {
      let headers: Headers;
      try {
        headers = new Headers(init.headers);
      } catch {
        throw unavailable('request', 'invalid_request');
      }

      if (
        endpoint !== MODULEAPI_ENDPOINT ||
        init.method !== 'POST' ||
        init.redirect !== 'error' ||
        typeof init.body !== 'string' ||
        !init.body.length ||
        Buffer.byteLength(init.body) > policy.requestBytes ||
        !(init.signal instanceof AbortSignal) ||
        typeof guard !== 'function' ||
        Object.keys(init).some((key) => !['method', 'redirect', 'body', 'headers', 'signal'].includes(key)) ||
        headers.get('content-type') !== 'application/json' ||
        headers.get('accept') !== 'application/json' ||
        !/^Bearer [A-Za-z0-9_-]{16,512}$/.test(headers.get('authorization') ?? '') ||
        [...headers.keys()].some((key) => !['authorization', 'content-type', 'accept'].includes(key))
      ) {
        throw unavailable('request', 'invalid_request');
      }

      const body = init.body,
        signal = init.signal;

      if (active >= MAX_CONCURRENT || localActive >= maxConcurrent) {
        throw unavailable('connect', 'limit');
      }

      active++;
      localActive++;
      const expires = performance.now() + policy.timeoutMs;
      let enteredGuard = false;
      const attempt = (budget: number) =>
        new Promise<Response>((resolve, reject) => {
          let settled = false,
            phase: FailurePhase = 'connect';

          // eslint-disable-next-line prefer-const -- Pre-abort cleanup runs before the deadline is installed.
          let deadline: ReturnType<typeof setTimeout> | undefined;
          let phaseDeadline: ReturnType<typeof setTimeout> | undefined;
          const resources: Array<{ destroy(): void }> = [];
          const cleanup = () => {
            clearTimeout(deadline);
            clearTimeout(phaseDeadline);
            signal.removeEventListener('abort', abort);
            // Do not destroy the underlying tunnel inside TLSWrap's native read callback.
            setImmediate(() => {
              for (const resource of resources) {
                resource.destroy();
              }
            });
          };
          const fail = (reason: FailureReason = 'io_error', at: FailurePhase = phase, status?: unknown) => {
            if (settled) {
              return;
            }

            const error = diagnoseModuleApiHttp(unavailable(at, reason), status);
            settled = true;
            cleanup();
            reject(error);
          };
          const abort = () => {
            if (settled) {
              return;
            }

            const error = new Error('ModuleAPI transport unavailable');
            stoppedDiagnostic(signal, error);
            settled = true;
            cleanup();
            reject(error);
          };
          const live = () => {
            if (signal.aborted) {
              abort();
            }

            if (performance.now() >= expires) {
              fail('timeout', 'deadline');
            }

            return !settled;
          };
          const timeout = (milliseconds: number, at: FailurePhase) => {
            clearTimeout(phaseDeadline);
            phaseDeadline = setTimeout(() => fail('timeout', at), Math.min(milliseconds, budget));
          };
          signal.addEventListener('abort', abort, { once: true });

          if (!live()) {
            return;
          }

          deadline = setTimeout(() => fail('timeout', 'deadline'), budget);
          timeout(CONNECT_TIMEOUT_MS, 'connect');
          try {
            const tunnel = httpRequest({
              hostname: GATEWAY.host,
              port: GATEWAY.port,
              method: 'CONNECT',
              path: `${HOST}:443`,
              headers: { host: `${HOST}:443` },
              agent: false,
              maxHeaderSize: 8192,
            });
            resources.push(tunnel);
            tunnel.on('error', () => fail());
            tunnel.on('response', (response) => {
              response.destroy();
              fail('rejected', 'connect');
            });
            tunnel.on('connect', (response, socket, head) => {
              resources.push(socket);
              socket.on('error', () => fail());

              if (!live()) {
                socket.destroy();

                return;
              }

              if (phase !== 'connect' || response.statusCode !== 200 || head.length) {
                fail('rejected', 'connect');

                return;
              }

              phase = 'tls';
              timeout(TLS_TIMEOUT_MS, 'tls');
              socket.setTimeout(0);
              try {
                const secure = tlsConnect({
                  socket,
                  servername: HOST,
                  rejectUnauthorized: true,
                  checkServerIdentity,
                  minVersion: 'TLSv1.2',
                  ALPNProtocols: ['http/1.1'],
                });
                resources.push(secure);
                secure.on('error', () => fail());
                secure.once('secureConnect', () => {
                  if (!live()) {
                    return;
                  }

                  try {
                    // Explicit identity verification also applies to a preconnected CONNECT socket.
                    if (
                      !secure.authorized ||
                      checkServerIdentity(HOST, secure.getPeerCertificate()) ||
                      (secure.alpnProtocol && secure.alpnProtocol !== 'http/1.1')
                    ) {
                      fail('rejected', 'tls');

                      return;
                    }

                    clearTimeout(phaseDeadline);
                    secure.setTimeout(budget, () => fail('timeout'));
                    phase = 'dispatch_guard';
                    enteredGuard = true;
                    let open = true,
                      sent = false;
                    const rejectGuard = (): never => {
                      fail('rejected', 'dispatch_guard');
                      throw unavailable('dispatch_guard', 'rejected');
                    };
                    try {
                      const returned: unknown = guard(() => {
                        if (!open || sent || !live()) {
                          return rejectGuard();
                        }

                        sent = true;
                        const agent = new Agent({ keepAlive: false, maxSockets: 1, maxTotalSockets: 1 });
                        resources.push(agent);
                        // Never permit this agent to obtain a second socket or resolve/dial HOST.
                        let handedOut = false;
                        agent.createConnection = () => {
                          if (handedOut || !live()) {
                            throw unavailable('tls', 'rejected');
                          }

                          handedOut = true;

                          return secure;
                        };
                        phase = 'headers';
                        const request = httpsRequest(
                          {
                            hostname: HOST,
                            port: 443,
                            path: PATH,
                            method: 'POST',
                            agent,
                            maxHeaderSize: 8192,
                            headers: {
                              ...Object.fromEntries(headers),
                              'content-length': String(Buffer.byteLength(body)),
                              'accept-encoding': 'identity',
                              connection: 'close',
                            },
                          },
                          (result) => {
                            resources.push(result);
                            result.on('error', () => fail());
                            result.on('aborted', () => fail());

                            if (!live()) {
                              result.destroy();

                              return;
                            }

                            // Preserve only validated numeric status, never provider-controlled
                            // error bodies, headers or billing semantics.
                            if (result.statusCode !== 200) {
                              fail('http_error', 'headers', result.statusCode);

                              return;
                            }

                            if (
                              !/^application\/json(?:;|$)/i.test(result.headers['content-type'] ?? '') ||
                              (result.headers['content-encoding'] !== undefined &&
                                result.headers['content-encoding'] !== 'identity')
                            ) {
                              fail('invalid_type', 'headers');

                              return;
                            }

                            const length = result.headers['content-length'];

                            if (
                              length !== undefined &&
                              (!/^\d{1,10}$/.test(length) || Number(length) > policy.responseBytes)
                            ) {
                              fail('limit', 'headers');

                              return;
                            }

                            phase = 'body';
                            let bytes = 0;
                            const chunks: Buffer[] = [];
                            result.on('data', (chunk: Buffer) => {
                              if (!live()) {
                                return;
                              }

                              bytes += chunk.length;

                              if (bytes > policy.responseBytes) {
                                fail('limit');

                                return;
                              }

                              chunks.push(chunk);
                            });
                            result.on('end', () => {
                              if (!live()) {
                                return;
                              }

                              if (!result.complete || (length !== undefined && bytes !== Number(length))) {
                                fail('invalid_shape');

                                return;
                              }

                              try {
                                const reply = new Response(new Uint8Array(Buffer.concat(chunks)), {
                                  status: 200,
                                  headers: { 'content-type': 'application/json' },
                                });
                                settled = true;
                                cleanup();
                                resolve(reply);
                              } catch {
                                fail();
                              }
                            });
                            result.on('close', () => {
                              if (!result.complete) {
                                fail();
                              }
                            });
                          },
                        );
                        resources.push(request);
                        request.on('error', () => fail());
                        request.on('upgrade', (_response, upgraded) => {
                          upgraded.destroy();
                          fail('rejected');
                        });
                        // First authenticated HTTP bytes are written only inside this synchronous guard.
                        request.end(body);

                        return undefined;
                      });

                      if (returned !== undefined) {
                        void Promise.resolve(returned).catch(() => {});
                        rejectGuard();
                      }

                      if (!sent) {
                        rejectGuard();
                      }
                    } catch {
                      fail('rejected', 'dispatch_guard');
                    } finally {
                      open = false;
                    }
                  } catch {
                    fail();
                  }
                });
              } catch {
                fail();
              }
            });
            tunnel.end();
          } catch {
            fail();
          }
        });
      try {
        return await attempt(policy.timeoutMs);
      } catch (error) {
        const detail = diagnostic(error);

        // A TLS handshake timeout precedes both quota dispatch and the POST.
        // Never replay a guard, a certificate failure or any authenticated traffic.
        if (
          enteredGuard ||
          detail?.phase !== 'tls' ||
          detail.reason !== 'timeout' ||
          signal.aborted ||
          policy.timeoutMs < 2 * TLS_TIMEOUT_MS
        ) {
          throw error;
        }

        await new Promise<void>((resolve) => setImmediate(resolve));
        const remaining = Math.floor(expires - performance.now());

        if (signal.aborted || remaining < TLS_TIMEOUT_MS) {
          throw error;
        }

        return await attempt(remaining);
      } finally {
        // Both attempts schedule socket teardown before releasing admission.
        setImmediate(() => {
          active--;
          localActive--;
        });
      }
    },
  });
}
