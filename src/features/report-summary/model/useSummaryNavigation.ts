import { useCallback, useEffect, useId, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { summaryFragmentId } from './summaryFragment';

function revealSummarySection(target: HTMLElement, focus: boolean) {
  const details = target.closest<HTMLDetailsElement>('.scan-summary-explanation');

  if (details) {
    // Interrupt a manual reveal in progress so the jump lands at the final position.
    details.dataset.contentsJump = '';
    details.open = true;
  }

  if (focus) {
    target.focus({ preventScroll: true });
  }

  target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

type Options = {
  reportLocation?: { hash: string };
  onJumpToSection?: (hash: string) => void;
  resultReady: boolean;
  pending: boolean;
  takeOptInFocus: () => boolean;
};

export function useSummaryNavigation({
  reportLocation,
  onJumpToSection,
  resultReady,
  pending,
  takeOptInFocus,
}: Options) {
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const contentsLabelId = useId();
  // Depend on location identity so revisiting the same hash reveals the target again.
  useEffect(() => {
    const id = summaryFragmentId(reportLocation?.hash ?? '');
    const section = panel.current;

    if (!id || !resultReady || !section || section.closest('[hidden], [inert]')) {
      return;
    }

    const target = section.ownerDocument.getElementById(id);

    if (target && section.contains(target)) {
      revealSummarySection(target, false);
    }
  }, [reportLocation, resultReady]);

  function jumpToSection(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    const link = event.currentTarget;
    const id = summaryFragmentId(link.hash);
    const target = id ? link.ownerDocument.getElementById(id) : null;

    if (!target) {
      return;
    }

    event.preventDefault();
    revealSummarySection(target, true);
    onJumpToSection?.(link.hash);
  }

  const explanationToggle = useRef<HTMLElement>(null);
  const retryOrCancel = useRef<HTMLButtonElement | null>(null);
  const restoreActionFocus = useRef(false);
  const trackButton = useCallback((button: HTMLButtonElement | null, action: boolean) => {
    if (!button) {
      return;
    }

    if (action) {
      retryOrCancel.current = button;
    }

    return () => {
      // Check focus before React removes the old control and the browser resets it to the body.
      if (button.ownerDocument.activeElement === button) {
        restoreActionFocus.current = true;
      }

      if (action) {
        retryOrCancel.current = null;
      }
    };
  }, []);
  const trackAction = useCallback(
    (button: HTMLButtonElement | null) => trackButton(button, true),
    [trackButton],
  );
  const trackSavedCheck = useCallback(
    (button: HTMLButtonElement | null) => trackButton(button, false),
    [trackButton],
  );

  useLayoutEffect(() => {
    const restoreOptInFocus = pending && takeOptInFocus();

    if (!restoreActionFocus.current && !restoreOptInFocus) {
      return;
    }

    restoreActionFocus.current = false;
    const doc = heading.current?.ownerDocument;

    if (!doc || doc.activeElement !== doc.body) {
      return;
    }

    const action = retryOrCancel.current;
    const target = action && !action.disabled ? action : (explanationToggle.current ?? heading.current);
    target?.focus();
  });

  return { heading, panel, contentsLabelId, jumpToSection, explanationToggle, trackAction, trackSavedCheck };
}
