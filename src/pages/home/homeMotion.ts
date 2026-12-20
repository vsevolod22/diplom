import { useSyncExternalStore } from 'react';

export type HomeMotionProps = {
  reducedMotion: boolean;
};

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia?.(reducedMotionQuery);

  if (!query) {
    return () => {};
  }

  if (query.addEventListener) {
    query.addEventListener('change', onChange);

    return () => query.removeEventListener('change', onChange);
  }

  query.addListener(onChange);

  return () => query.removeListener(onChange);
}

function readReducedMotion() {
  return window.matchMedia?.(reducedMotionQuery).matches ?? true;
}

export function useHomeReducedMotion() {
  return useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => true);
}
