import { useCallback, useEffect, useRef } from 'react';

/**
 * Хук откладывает выполнение переданного reset до момента размонтирования компонента.
 * Удобно использовать, когда нужно сначала сменить роут, а сбросить форму уже «за кадром».
 */
export const useDeferredReset = (reset: () => void) => {
  const shouldResetOnUnmountRef = useRef(false);

  const scheduleReset = useCallback(() => {
    shouldResetOnUnmountRef.current = true;
  }, []);

  const cancelScheduledReset = useCallback(() => {
    shouldResetOnUnmountRef.current = false;
  }, []);

  const performImmediateReset = useCallback(() => {
    cancelScheduledReset();
    reset();
  }, [cancelScheduledReset, reset]);

  useEffect(() => {
    return () => {
      if (shouldResetOnUnmountRef.current) {
        reset();
      }
    };
  }, [reset]);

  return {
    scheduleReset,
    cancelScheduledReset,
    performImmediateReset,
  } as const;
};
