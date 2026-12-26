import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import type { useReportPage } from './useReportPage';

type Options = { enabled: boolean; label: string; pageStart?: RefObject<HTMLElement | null> };

export function usePageFeedback(
  { enabled, label, pageStart }: Options,
  reader: ReturnType<typeof useReportPage>,
) {
  const { snapshot, page, historyInvalid, denied, pending, error, attempt, fetchPage } = reader;
  const pageStatus = useRef<HTMLDivElement>(null);
  const bottomTrigger = useRef<Element | null>(null);

  function trackTrigger(position: 'top' | 'bottom', trigger: HTMLButtonElement) {
    if (position === 'bottom' && pageStart) {
      bottomTrigger.current = trigger;
    }
  }

  useLayoutEffect(() => {
    if (pending || !bottomTrigger.current) {
      return;
    }

    if (!error && snapshot && bottomTrigger.current === document.activeElement) {
      pageStart?.current?.focus();
    }

    bottomTrigger.current = null;
  }, [pending, error, snapshot, pageStart]);

  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const retryRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => pageStatus.current),
    [trackRemoval],
  );
  useLayoutEffect(() => {
    restoreFocus(enabled && !pending && !denied && snapshot !== null && error === null);
  });

  function retryBack() {
    // Let Sonner restore its previous target on blur before focusing the status.
    const trigger = document.activeElement;

    if (trigger instanceof HTMLElement && trigger.matches('[data-sonner-toast] [data-action]')) {
      trigger.blur();
      pageStatus.current?.focus();
    }

    void fetchPage(attempt);
  }

  // Keep the retry mounted while a new attempt is pending, but dismiss the previous error toast.
  const visibleError = pending ? null : error;
  const failedBack = visibleError && page && !historyInvalid && attempt.index < page.index;
  useErrorToast(
    failedBack
      ? `Не удалось открыть страницу ${attempt.index + 1}`
      : visibleError
        ? `${label}: ${visibleError}`
        : null,
    failedBack ? retryBack : undefined,
  );

  return {
    pageStatus,
    trackTrigger,
    retryRef,
    uncheckedStatus:
      !page && !pending && (snapshot || error)
        ? (snapshot?.description.uncheckedStatus ?? 'Итог неизвестен')
        : null,
    showRetry: !!error && !denied && (!page || historyInvalid),
    showPrevious: !!page && (historyInvalid || (!!visibleError && !failedBack)),
  };
}
