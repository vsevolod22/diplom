import { useCallback, useLayoutEffect, useRef } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';

type FocusSnapshot = {
  id: string;
  generation: number;
  scroll: number;
  guard: AbortController;
  selection?: [number, number, 'forward' | 'backward' | 'none'];
};

// Only presentation state survives a background /me. Never hold a detached node or its value.
export function useAccountView(canSuspend: () => boolean) {
  const focus = useRef<FocusSnapshot | null>(null);
  const openBudget = useRef<number | null>(null);
  const clear = useCallback(() => {
    focus.current?.guard.abort();
    focus.current = null;
    openBudget.current = null;
  }, []);
  useLayoutEffect(() => clear, [clear]);

  const suspend = useCallback(
    (element: HTMLElement, scroll = window.scrollY) => {
      if (!element.id || !canSuspend()) {
        return;
      }

      focus.current?.guard.abort();
      const guard = new AbortController();
      const cancel = () => guard.abort();
      const options = { capture: true, signal: guard.signal };
      for (const event of ['focusin', 'pointerdown', 'keydown', 'wheel', 'touchstart']) {
        document.addEventListener(event, cancel, options);
      }
      // The disappearing control itself blurs on removal. Only leaving the window cancels resumption.
      window.addEventListener('blur', cancel, { signal: guard.signal });
      focus.current = {
        id: element.id,
        generation: scanSession().generation,
        scroll,
        guard,
        selection:
          element instanceof HTMLInputElement && element.type === 'password'
            ? [element.selectionStart ?? 0, element.selectionEnd ?? 0, element.selectionDirection ?? 'none']
            : undefined,
      };
    },
    [canSuspend],
  );

  const resume = useCallback((root: HTMLElement): 'cancel' | 'confirm' | undefined => {
    const saved = focus.current;

    if (!saved) {
      return;
    }

    const dialog = saved.id === 'account-password-confirm' || saved.id === 'account-password-cancel';
    const target = document.getElementById(saved.id);

    if (!dialog && !root.contains(target)) {
      return;
    }

    focus.current = null;

    if (saved.guard.signal.aborted) {
      return;
    }

    saved.guard.abort();

    if (
      saved.generation !== scanSession().generation ||
      !document.hasFocus() ||
      document.activeElement !== document.body
    ) {
      return;
    }

    if (saved.scroll !== window.scrollY) {
      window.scrollTo({ top: saved.scroll, behavior: 'instant' });
    }

    if (dialog) {
      return saved.id === 'account-password-confirm' ? 'confirm' : 'cancel';
    }

    if (
      !target ||
      target.matches(':disabled') ||
      (!target.matches('summary') && target.closest('details:not([open])'))
    ) {
      return;
    }

    target.focus({ preventScroll: true });

    if (saved.selection && target instanceof HTMLInputElement) {
      target.setSelectionRange(...saved.selection);
    }

    const bounds = target.getBoundingClientRect();

    if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
      target.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
  }, []);

  const budgetDetails = useCallback(
    (details: HTMLDetailsElement | null) => {
      if (!details) {
        return;
      }

      const generation = scanSession().generation;

      if (openBudget.current === generation) {
        details.open = true;
      }

      openBudget.current = null;
      resume(details);

      return () => {
        if (!canSuspend() || scanSession().generation !== generation) {
          return;
        }

        openBudget.current = details.open ? generation : null;
        const active = document.activeElement;

        if (active instanceof HTMLElement && details.contains(active)) {
          suspend(active);
        }
      };
    },
    [canSuspend, resume, suspend],
  );

  return { suspend, resume, budgetDetails, clear };
}
