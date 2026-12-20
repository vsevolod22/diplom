import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

// Focus a hash target once per history entry after an asynchronously rendered section appears.
// Other hashes and later re-renders must not move focus.
export function useHashTargetFocus(id: string | null, revision?: unknown) {
  const location = useLocation();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!id || location.hash !== `#${id}`) {
      return;
    }

    const navigation = `${location.key}:${location.hash}`;

    if (handled.current === navigation) {
      return;
    }

    const target = document.getElementById(id);

    if (!target || target.closest('[hidden]')) {
      return;
    }

    handled.current = navigation;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, [id, location.hash, location.key, revision]);
}
