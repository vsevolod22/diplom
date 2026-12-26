import { useRef } from 'react';
import { TranslationError } from '@/shared/api/scans/advisoryTranslationClient';
import type { TranslationIntent } from '@/shared/api/scans/advisoryTranslationContract';

export type Operation = 'read' | TranslationIntent;

export function useTranslationRequest(current: () => boolean) {
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);

  function invalidate() {
    generation.current++;
    request.current?.abort();
    request.current = null;
  }

  function busy() {
    return request.current !== null;
  }

  function begin(action: Operation) {
    const controller = new AbortController();
    const version = ++generation.current;
    request.current = controller;
    const ownsRequest = () => generation.current === version;
    const live = () => ownsRequest() && !controller.signal.aborted && current();
    let timedOut = false;
    const timer = setTimeout(
      () => {
        timedOut = true;
        controller.abort();
      },
      action === 'read' ? 45_000 : 120_000,
    );
    const stopped = new Promise<never>((_, reject) =>
      controller.signal.addEventListener(
        'abort',
        () => reject(new TranslationError(timedOut ? 'TIMEOUT' : 'ABORTED')),
        { once: true },
      ),
    );

    function wait<T>(task: Promise<T>) {
      return Promise.race([task, stopped]);
    }

    function finish(onRelease: () => void) {
      clearTimeout(timer);

      if (ownsRequest()) {
        request.current = null;
        onRelease();
      }

      controller.abort();
    }

    return { signal: controller.signal, version, ownsRequest, live, wait, finish };
  }

  return { busy, begin, invalidate };
}
