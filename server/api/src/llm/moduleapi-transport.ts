import type { IncomingMessage } from 'node:http';
import { request as httpsRequest, type Agent } from 'node:https';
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
import { createPaidAttempt } from './paid-transport-attempt.js';
import { dispatchPaidRequest, readPaidRequest, readPaidResponse } from './paid-transport-http.js';
import { MODULEAPI_TUNNEL } from './paid-transport-tunnel.js';

const { host, path, tlsMs } = MODULEAPI_TUNNEL;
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
  if (String(MODULEAPI_ENDPOINT) !== `https://${host}${path}`) {
    throw moduleApiConfigurationError();
  }

  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > MAX_CONCURRENT) {
    throw moduleApiConfigurationError();
  }

  let localActive = 0;

  return Object.freeze({
    async sendGuarded(endpoint, init, guard): Promise<Response> {
      const request = readPaidRequest(endpoint === MODULEAPI_ENDPOINT, init, guard, policy.requestBytes);

      if (!request) {
        throw unavailable('request', 'invalid_request');
      }

      const { signal } = request;

      if (active >= MAX_CONCURRENT || localActive >= maxConcurrent) {
        throw unavailable('connect', 'limit');
      }

      active++;
      localActive++;
      const expires = performance.now() + policy.timeoutMs;
      let enteredGuard = false;
      const attempt = (budget: number) =>
        new Promise<Response>((resolve, reject) => {
          const state = createPaidAttempt(signal, { expires, budget }, fail, abort);

          function fail(
            reason: FailureReason = 'io_error',
            at: FailurePhase = state.phase,
            status?: unknown,
          ) {
            if (state.settled) {
              return;
            }

            const error = diagnoseModuleApiHttp(unavailable(at, reason), status);
            state.finish();
            reject(error);
          }

          function abort() {
            if (state.settled) {
              return;
            }

            const error = new Error('ModuleAPI transport unavailable');
            stoppedDiagnostic(signal, error);
            state.finish();
            reject(error);
          }

          function rejectHttpFailure(result: IncomingMessage) {
            // Retain only validated numeric status. Never inspect upstream headers or body.
            fail('http_error', 'headers', result.statusCode);
          }

          function post(agent: Agent, headers: Record<string, string>) {
            return httpsRequest(
              { hostname: host, port: 443, path, method: 'POST', agent, maxHeaderSize: 8192, headers },
              (result) => readPaidResponse(state, result, policy.responseBytes, resolve, rejectHttpFailure),
            );
          }

          MODULEAPI_TUNNEL.open(state, (secure) => {
            enteredGuard = true;
            dispatchPaidRequest(state, secure, request, unavailable, post);
          });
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
          policy.timeoutMs < 2 * tlsMs
        ) {
          throw error;
        }

        await new Promise<void>((resolve) => setImmediate(resolve));
        const remaining = Math.floor(expires - performance.now());

        if (signal.aborted || remaining < tlsMs) {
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
