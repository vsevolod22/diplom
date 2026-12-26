import { useRef } from 'react';
import { summaryDeadline, type SummaryOperation } from './summaryRequest';

type RequestPhase = 'waiting' | 'context' | 'generation' | 'verification';

export function useSummaryRequest(
  current: () => boolean,
  setOperation: (operation: SummaryOperation | null) => void,
  setPhase: (phase: RequestPhase) => void,
  prepare: (kind: SummaryOperation, recoveringFailure: boolean) => void,
) {
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);

  function invalidate() {
    generation.current++;
    request.current?.abort();
    request.current = null;
  }

  function begin(kind: SummaryOperation, recoveringFailure = false) {
    const controller = new AbortController();
    request.current = controller;
    const version = ++generation.current;
    setOperation(kind);
    setPhase(kind === 'generation' ? 'waiting' : 'context');
    prepare(kind, recoveringFailure);

    const timeout = kind === 'generation' ? 120_000 : recoveringFailure ? 10_000 : 45_000;
    const deadline = summaryDeadline(controller, timeout);
    const isLatest = () => generation.current === version;
    const live = () => isLatest() && !controller.signal.aborted && current();

    function updatePhase(next: RequestPhase) {
      if (live()) {
        setPhase(next);
      }
    }

    function finish() {
      deadline.close();

      if (isLatest()) {
        request.current = null;
        setOperation(null);
      }
    }

    return { signal: controller.signal, wait: deadline.wait, isLatest, live, updatePhase, finish };
  }

  return { busy: () => request.current !== null, begin, invalidate };
}
