import type { ClientRequest, IncomingMessage } from 'node:http';
import { Agent } from 'node:https';
import type { TLSSocket } from 'node:tls';
import type { PaidAttempt } from './paid-transport-attempt.js';
import type { FailurePhase, FailureReason } from './provider-diagnostic.js';

type Guard = (send: () => undefined) => void;
type PaidRequest = { headers: Headers; body: string; signal: AbortSignal; guard: Guard };

export function readPaidRequest(
  matchesEndpoint: boolean,
  init: RequestInit,
  guard: Guard,
  requestBytes: number,
): PaidRequest | undefined {
  let headers: Headers;
  try {
    headers = new Headers(init.headers);
  } catch {
    return;
  }

  if (
    !matchesEndpoint ||
    init.method !== 'POST' ||
    init.redirect !== 'error' ||
    typeof init.body !== 'string' ||
    !init.body.length ||
    Buffer.byteLength(init.body) > requestBytes ||
    !(init.signal instanceof AbortSignal) ||
    typeof guard !== 'function' ||
    Object.keys(init).some((key) => !['method', 'redirect', 'body', 'headers', 'signal'].includes(key)) ||
    headers.get('content-type') !== 'application/json' ||
    headers.get('accept') !== 'application/json' ||
    !/^Bearer [A-Za-z0-9_-]{16,512}$/.test(headers.get('authorization') ?? '') ||
    [...headers.keys()].some((key) => !['authorization', 'content-type', 'accept'].includes(key))
  ) {
    return;
  }

  return { headers, body: init.body, signal: init.signal, guard };
}

export function dispatchPaidRequest(
  attempt: PaidAttempt,
  secure: TLSSocket,
  { guard, headers, body }: PaidRequest,
  unavailable: (phase: FailurePhase, reason: FailureReason) => Error,
  post: (agent: Agent, headers: Record<string, string>) => ClientRequest,
) {
  const { fail, live, resources } = attempt;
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
      // Never permit a second socket or a fresh DNS lookup after TLS verification.
      let handedOut = false;
      agent.createConnection = () => {
        if (handedOut || !live()) {
          throw unavailable('tls', 'rejected');
        }

        handedOut = true;

        return secure;
      };
      attempt.phase = 'headers';
      const request = post(agent, {
        ...Object.fromEntries(headers),
        'content-length': String(Buffer.byteLength(body)),
        'accept-encoding': 'identity',
        connection: 'close',
      });
      attempt.watch(request);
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
}

export function readPaidResponse(
  attempt: PaidAttempt,
  result: IncomingMessage,
  responseBytes: number,
  resolve: (reply: Response) => void,
  onHttpError: (result: IncomingMessage) => void,
) {
  const { fail, live } = attempt;
  attempt.watch(result);
  result.on('aborted', () => fail());

  if (!live()) {
    result.destroy();

    return;
  }

  // The provider decides whether an error response may be inspected at all.
  if (result.statusCode !== 200) {
    onHttpError(result);

    return;
  }

  if (
    !/^application\/json(?:;|$)/i.test(result.headers['content-type'] ?? '') ||
    (result.headers['content-encoding'] !== undefined && result.headers['content-encoding'] !== 'identity')
  ) {
    fail('invalid_type', 'headers');

    return;
  }

  const length = result.headers['content-length'];

  if (length !== undefined && (!/^\d{1,10}$/.test(length) || Number(length) > responseBytes)) {
    fail('limit', 'headers');

    return;
  }

  attempt.phase = 'body';
  let bytes = 0;
  const chunks: Buffer[] = [];
  result.on('data', (chunk: Buffer) => {
    if (!live()) {
      return;
    }

    bytes += chunk.length;

    if (bytes > responseBytes) {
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
      attempt.finish();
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
}
