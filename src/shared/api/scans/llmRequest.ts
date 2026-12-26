import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';

export function currentLlmSession(session: ReturnType<typeof scanSession>) {
  const now = scanSession();

  return !!session.subject && now.subject === session.subject && now.generation === session.generation;
}

// Race the deadline against fetch even when the transport ignores cancellation.
// Each client retains its own response reader and maps aborts to its own errors.
export function startLlmRequest(
  signal: AbortSignal,
  timeoutMs: number,
  onStop: (timedOut: boolean) => Error,
) {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  const unsubscribe = subscribeScanSession(abort);
  signal.addEventListener('abort', abort, { once: true });

  if (signal.aborted) {
    abort();
  }

  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, timeoutMs);
  const stopped = new Promise<never>((_, reject) => {
    const stop = () => reject(onStop(timedOut));
    controller.signal.addEventListener('abort', stop, { once: true });

    if (controller.signal.aborted) {
      stop();
    }
  });

  return {
    signal: controller.signal,
    stopped,
    get timedOut() {
      return timedOut;
    },
    dispose() {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort', abort);
      abort();
    },
  };
}
