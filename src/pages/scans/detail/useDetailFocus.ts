import { useCallback, useLayoutEffect, useRef } from 'react';
import { reportCoverageIds } from '@/features/scans/report/navigation';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import type { detailSnapshot, reportReadiness, StatusRead } from './scanDetailReadiness';

export function useScoreDetails(snapshotGuard: StatusRead['snapshotGuard']) {
  const scoreDetails = useRef<HTMLDetailsElement>(null);

  function showScoreDetails() {
    const details = scoreDetails.current;

    if (!details || snapshotGuard.accessFailure || !snapshotGuard.retainable) {
      return false;
    }

    details.open = true;
    const summary = details.querySelector('summary');
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView?.({ block: 'center', behavior: 'instant' });

    return true;
  }

  return { scoreDetails, showScoreDetails };
}

export function useDetailFocus(
  { enabled, scan }: StatusRead,
  { showStatusRetry, showSnapshot }: ReturnType<typeof detailSnapshot>,
) {
  const snapshot = scan.data;
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const resultsLink = useRef<HTMLAnchorElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const trackCancel = useCallback(
    (button: HTMLButtonElement | null) =>
      trackRemoval(button, () => resultsLink.current ?? statusHeading.current),
    [trackRemoval],
  );
  const trackStatusRetry = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => statusHeading.current),
    [trackRemoval],
  );
  const trackPdfButton = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => statusHeading.current),
    [trackRemoval],
  );

  useLayoutEffect(() => {
    // Consume a focus handoff when the report (and its PDF action) is replaced by a denial.
    restoreFocus(enabled && !showStatusRetry);
  }, [enabled, showStatusRetry, restoreFocus, showSnapshot, snapshot?.state]);

  return { statusHeading, resultsLink, trackCancel, trackStatusRetry, trackPdfButton };
}

export function useCoverageFocus({ active, reportReady }: ReturnType<typeof reportReadiness>) {
  const wasActive = useRef(false);
  useLayoutEffect(() => {
    const finished = wasActive.current && reportReady;
    wasActive.current = active;

    if (!finished) {
      return;
    }

    const focused = document.activeElement;

    if (focused?.id === reportCoverageIds.disclosure && !focused.closest('[hidden], [inert]')) {
      // The chat launcher occupies the bottom right corner of the newly published report.
      focused.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
  }, [active, reportReady]);
}
