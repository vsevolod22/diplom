import { ConflictException } from '@nestjs/common';
import { abortDiagnostic, stoppedDiagnostic } from './provider-diagnostic.js';

export function requireActiveCaller(signal: AbortSignal): void {
  if (signal.aborted) {
    const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
    stoppedDiagnostic(signal, error);
    throw error;
  }
}

// The standalone summary checks an already-aborted caller during admission.
export function watchCaller(signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => abortDiagnostic(controller, 'caller_abort');
  signal.addEventListener('abort', abort, { once: true });

  return { controller, detach: () => signal.removeEventListener('abort', abort) };
}

export function followCaller(signal: AbortSignal) {
  const watch = watchCaller(signal);

  if (signal.aborted) {
    abortDiagnostic(watch.controller, 'caller_abort');
  }

  return watch;
}

// Chat and translation keep the owner's capacity slot until the HTTP response
// finishes. A failed generation releases it after cancellation and quota cleanup.
export function startResponseScope(signal: AbortSignal, releaseCapacity: () => void) {
  let transferred = false;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      releaseCapacity();
    }
  };
  const { controller, detach } = followCaller(signal);

  return {
    controller,
    transfer() {
      transferred = true;

      return release;
    },
    close() {
      detach();
      controller.abort();

      if (!transferred) {
        release();
      }
    },
  };
}
