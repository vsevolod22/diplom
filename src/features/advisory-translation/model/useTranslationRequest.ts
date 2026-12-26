import { useRef } from 'react';
import { TranslationError } from '@/shared/api/scans/advisoryTranslationClient';
import type { TranslationIntent } from '@/shared/api/scans/advisoryTranslationContract';
import { startReportDeadline } from '@/shared/api/scans/reportDeadline';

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
    const deadline = startReportDeadline(
      controller,
      action === 'read' ? 45_000 : 120_000,
      (code) => new TranslationError(code),
    );

    function finish(onRelease: () => void) {
      deadline.clear();

      if (ownsRequest()) {
        request.current = null;
        onRelease();
      }

      controller.abort();
    }

    return { signal: controller.signal, version, ownsRequest, live, wait: deadline.wait, finish };
  }

  return { busy, begin, invalidate };
}
