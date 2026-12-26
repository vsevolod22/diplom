// One deadline covers the entire operation, including clients that ignore AbortSignal.
// The caller owns the controller and decides when to release the request relative to abort().
export function startReportDeadline(
  controller: AbortController,
  timeoutMs: number,
  error: (code: 'TIMEOUT' | 'ABORTED') => Error,
) {
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const stopped = new Promise<never>((_, reject) =>
    controller.signal.addEventListener('abort', () => reject(error(timedOut ? 'TIMEOUT' : 'ABORTED')), {
      once: true,
    }),
  );

  return {
    wait<T>(operation: Promise<T>) {
      return Promise.race([operation, stopped]);
    },
    clear() {
      clearTimeout(timer);
    },
  };
}
