import type { IncomingMessage } from 'node:http';
import { request as httpsRequest, type Agent } from 'node:https';
import {
  checkedOpenAiPolicy,
  OPENAI_ENDPOINT,
  openAiConfigurationError,
  type OpenAiPolicy,
} from './openai-policy.js';
import type { OpenAiGuardedTransport } from './openai-provider.js';
import { diagnose, stoppedDiagnostic, type FailurePhase, type FailureReason } from './provider-diagnostic.js';
import { OPENAI_ERROR_BODY_BYTES, OPENAI_ERROR_BODY_MS, openAiErrorBody } from './openai-http-diagnostic.js';
import { createPaidAttempt } from './paid-transport-attempt.js';
import { dispatchPaidRequest, readPaidRequest, readPaidResponse } from './paid-transport-http.js';
import { OPENAI_TUNNEL } from './paid-transport-tunnel.js';

const { host, path } = OPENAI_TUNNEL;
const MAX_CONCURRENT = 8;
// A process-wide cap also covers multiple provider/transport instances. No queue/retry.
let active = 0;
const unavailable = (phase: FailurePhase, reason: FailureReason) =>
  diagnose(new Error('OpenAI transport unavailable'), phase, reason);

// Trusted server composition only. No fetch callable, arbitrary gateway, env endpoint,
// ambient proxy, shared OpenRouter agent or direct-network fallback is exposed.
export function makeOpenAiTransport(policy: OpenAiPolicy, maxConcurrent: number): OpenAiGuardedTransport {
  checkedOpenAiPolicy(policy);

  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > MAX_CONCURRENT) {
    throw openAiConfigurationError();
  }

  let localActive = 0;

  return Object.freeze({
    async sendGuarded(endpoint, init, guard): Promise<Response> {
      const request = readPaidRequest(endpoint === OPENAI_ENDPOINT, init, guard, policy.requestBytes);

      if (!request) {
        throw unavailable('request', 'invalid_request');
      }

      const { signal } = request;

      if (active >= MAX_CONCURRENT || localActive >= maxConcurrent) {
        throw unavailable('connect', 'limit');
      }

      active++;
      localActive++;

      return new Promise<Response>((resolve, reject) => {
        let httpFailure:
          | { error: Error; status: number; body: ReturnType<typeof openAiErrorBody> }
          | undefined;
        const expires = performance.now() + policy.timeoutMs;
        const attempt = createPaidAttempt(signal, { expires, budget: policy.timeoutMs }, fail, abort, () => {
          // Hold both slots until the tunnel has been destroyed.
          active--;
          localActive--;
        });

        function fail(reason: FailureReason = 'io_error', at: FailurePhase = attempt.phase) {
          if (attempt.settled) {
            return;
          }

          const error =
            httpFailure && at !== 'dispatch_guard'
              ? httpFailure.body.finish(httpFailure.error, httpFailure.status, false)
              : unavailable(at, reason);
          attempt.finish();
          reject(error);
        }

        function abort() {
          if (attempt.settled) {
            return;
          }

          const error = new Error('OpenAI transport unavailable');
          stoppedDiagnostic(signal, error);
          attempt.finish();
          reject(httpFailure ? httpFailure.body.finish(httpFailure.error, httpFailure.status, false) : error);
        }

        function readHttpFailure(result: IncomingMessage) {
          const status = result.statusCode ?? 0;
          const errorBody = openAiErrorBody(policy.responseBytes);
          const error = unavailable('headers', 'http_error');
          httpFailure = { error, status, body: errorBody };
          const length = result.headers['content-length'];

          if (
            status < 400 ||
            !/^application\/json(?:;|$)/i.test(result.headers['content-type'] ?? '') ||
            (result.headers['content-encoding'] !== undefined &&
              result.headers['content-encoding'] !== 'identity') ||
            (length !== undefined &&
              (!/^\d{1,10}$/.test(length) ||
                Number(length) > Math.min(policy.responseBytes, OPENAI_ERROR_BODY_BYTES)))
          ) {
            fail('http_error', 'headers');

            return;
          }

          // Best-effort finite metadata only; never return/log the upstream body.
          attempt.timeout(OPENAI_ERROR_BODY_MS, 'headers');
          let bytes = 0;
          result.on('data', (chunk: Buffer) => {
            if (!attempt.live()) {
              return;
            }

            bytes += chunk.length;

            if (!errorBody.append(chunk)) {
              fail('http_error', 'headers');
            }
          });
          result.on('end', () => {
            if (!attempt.live()) {
              return;
            }

            errorBody.finish(
              error,
              status,
              result.complete && (length === undefined || bytes === Number(length)),
            );
            fail('http_error', 'headers');
          });
          result.on('close', () => {
            if (!result.complete) {
              fail('http_error', 'headers');
            }
          });
        }

        function post(agent: Agent, headers: Record<string, string>) {
          return httpsRequest(
            { hostname: host, port: 443, path, method: 'POST', agent, maxHeaderSize: 8192, headers },
            (result) => readPaidResponse(attempt, result, policy.responseBytes, resolve, readHttpFailure),
          );
        }

        OPENAI_TUNNEL.open(attempt, (secure) => {
          dispatchPaidRequest(attempt, secure, request, unavailable, post);
        });
      });
    },
  });
}
