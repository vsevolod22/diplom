import type { ClientRequest, IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import type { TLSSocket } from 'node:tls';
import type { FailurePhase, FailureReason } from './provider-diagnostic.js';

type Fail = (reason?: FailureReason, at?: FailurePhase) => void;
type Resource = { destroy(): void };

// Timers and sockets belong to one tunnel. Admission may span more than one tunnel.
export function createPaidAttempt(
  signal: AbortSignal,
  timing: { expires: number; budget: number },
  fail: Fail,
  abort: () => void,
  afterDestroy?: () => void,
) {
  const resources: Resource[] = [];
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let phaseDeadline: ReturnType<typeof setTimeout> | undefined;
  let settled = false;

  function finish() {
    settled = true;
    clearTimeout(deadline);
    clearTimeout(phaseDeadline);
    signal.removeEventListener('abort', abort);
    // TLSWrap can still be in its native read callback. Destroy in acquisition order.
    setImmediate(() => {
      try {
        for (const resource of resources) {
          resource.destroy();
        }
      } finally {
        afterDestroy?.();
      }
    });
  }

  function live() {
    if (signal.aborted) {
      abort();
    }

    if (performance.now() >= timing.expires) {
      fail('timeout', 'deadline');
    }

    return !settled;
  }

  function timeout(milliseconds: number, at: FailurePhase) {
    clearTimeout(phaseDeadline);
    phaseDeadline = setTimeout(() => fail('timeout', at), Math.min(milliseconds, timing.budget));
  }

  function start(connectMs: number) {
    signal.addEventListener('abort', abort, { once: true });

    if (!live()) {
      return false;
    }

    deadline = setTimeout(() => fail('timeout', 'deadline'), timing.budget);
    timeout(connectMs, 'connect');

    return true;
  }

  function watch(resource: ClientRequest | IncomingMessage | Socket) {
    resources.push(resource);
    resource.on('error', () => fail());
  }

  function connect(
    tunnel: ClientRequest,
    onConnect: (response: IncomingMessage, socket: Socket, head: Buffer) => void,
  ) {
    watch(tunnel);
    tunnel.on('response', (response) => {
      response.destroy();
      fail('rejected', 'connect');
    });
    tunnel.on('connect', (response, socket, head) => {
      watch(socket);

      if (!live()) {
        socket.destroy();

        return;
      }

      onConnect(response, socket, head);
    });
    tunnel.end();
  }

  function waitForTls(secure: TLSSocket, onSecureConnect: () => void) {
    watch(secure);
    secure.once('secureConnect', () => {
      if (!live()) {
        return;
      }

      try {
        onSecureConnect();
      } catch {
        fail();
      }
    });
  }

  const attempt = {
    phase: 'connect' as FailurePhase,
    resources,
    get settled() {
      return settled;
    },
    start,
    watch,
    connect,
    waitForTls,
    live,
    fail,
    timeout,
    enterGuard(secure: TLSSocket) {
      clearTimeout(phaseDeadline);
      secure.setTimeout(timing.budget, () => fail('timeout'));
      attempt.phase = 'dispatch_guard';
    },
    finish,
  };

  return attempt;
}

export type PaidAttempt = ReturnType<typeof createPaidAttempt>;
