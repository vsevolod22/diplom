import { useCallback, useRef } from 'react';

type ResolveTarget = () => HTMLElement | null;

export function useFocusAfterRemoval() {
  const pending = useRef<{ element: HTMLElement; resolveTarget: ResolveTarget } | null>(null);

  const trackRemoval = useCallback((element: HTMLElement | null, resolveTarget: ResolveTarget) => {
    if (!element) {
      return;
    }

    return () => {
      // Check focus before React detaches the node; body focus alone cannot prove ownership.
      const doc = element.ownerDocument;

      if (element.contains(doc.activeElement) && doc.hasFocus()) {
        pending.current = { element, resolveTarget };
      }
    };
  }, []);

  const restoreFocus = useCallback((allowed: boolean) => {
    const removed = pending.current;
    pending.current = null;

    if (!removed || !allowed || removed.element.isConnected) {
      return;
    }

    const doc = removed.element.ownerDocument;

    if (doc.activeElement === doc.body) {
      removed.resolveTarget()?.focus();
    }
  }, []);

  return { trackRemoval, restoreFocus };
}
