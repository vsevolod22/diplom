import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { abortDiagnostic, diagnose, stoppedDiagnostic } from './provider-diagnostic.js';

export function stoppedRequest(signal: AbortSignal) {
  const error = new ServiceUnavailableException({ errorCode: 'LLM_REQUEST_ABORTED' });
  stoppedDiagnostic(signal, error);

  return error;
}

export function requireActiveCaller(signal: AbortSignal) {
  if (signal.aborted) {
    const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
    stoppedDiagnostic(signal, error);
    throw error;
  }
}

// Synchronous SQLite work can cross expiry before the timer gets a turn.
export function assertSummaryDeadline(expiresAt?: number): void {
  if (expiresAt !== undefined && Date.now() >= expiresAt) {
    throw diagnose(
      new ServiceUnavailableException({ errorCode: 'LLM_REQUEST_ABORTED' }),
      'deadline',
      'timeout',
    );
  }
}

function watchCaller(signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => abortDiagnostic(controller, 'caller_abort');
  signal.addEventListener('abort', abort, { once: true });

  return { controller, detach: () => signal.removeEventListener('abort', abort) };
}

export function startSummaryDeadline(signal: AbortSignal, policy: { timeoutMs: number }) {
  const { controller, detach } = watchCaller(signal);

  if (signal.aborted) {
    abortDiagnostic(controller, 'caller_abort');
  }

  const expiresAt = Date.now() + policy.timeoutMs;
  const deadline = setTimeout(() => abortDiagnostic(controller, 'deadline'), policy.timeoutMs);
  let rejectStopped!: (error: unknown) => void;
  const stopped = new Promise<never>((_, reject) => {
    rejectStopped = reject;
  });
  const onStopped = () => rejectStopped(stoppedRequest(controller.signal));

  if (controller.signal.aborted) {
    onStopped();
  } else {
    controller.signal.addEventListener('abort', onStopped, { once: true });
  }

  void stopped.catch(() => {});

  return {
    signal: controller.signal,
    expiresAt,
    stopped,
    close() {
      clearTimeout(deadline);
      detach();
      controller.signal.removeEventListener('abort', onStopped);
      controller.abort();
    },
  };
}

// Standalone requests check the caller during admission and only subscribe to
// provider cancellation after configuration and authorization have succeeded.
export function startStandaloneDeadline(signal: AbortSignal, policy: { timeoutMs: number }) {
  const { controller, detach } = watchCaller(signal);
  const deadline = setTimeout(() => abortDiagnostic(controller, 'deadline'), policy.timeoutMs);

  return {
    signal: controller.signal,
    watchProvider() {
      const stopped = new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(stoppedRequest(controller.signal)), {
          once: true,
        }),
      );
      // Admission can throw before Promise.race attaches its rejection handler.
      void stopped.catch(() => {});

      return stopped;
    },
    close() {
      clearTimeout(deadline);
      detach();
      controller.abort();
    },
  };
}
