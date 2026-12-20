import { useLayoutEffect, useState, type ReactNode } from 'react';

// Hold only the last committed content during exit. New results arriving after
// dismissal must never flash in the closing panel.
export function useExitContent(open: boolean, children: ReactNode, duration: number) {
  const [lastOpen, setLastOpen] = useState<ReactNode>(open ? children : null);

  useLayoutEffect(() => {
    if (open) {
      setLastOpen(children);
    }
  }, [open, children]);

  useLayoutEffect(() => {
    if (open || lastOpen == null) {
      return;
    }

    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      setLastOpen(null);

      return;
    }

    const timer = window.setTimeout(() => setLastOpen(null), duration);

    return () => window.clearTimeout(timer);
  }, [open, duration, lastOpen]);

  return open ? children : lastOpen;
}
