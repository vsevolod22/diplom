import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

export type RateLimitWait = {
  /** Absolute timestamp in milliseconds; local fallback when the server omitted a valid deadline. */
  retryAt: number;
  /** False when the server did not send a usable Retry-After value. */
  deadlineKnown: boolean;
};

export type RateLimitWaitState = {
  active: boolean;
  remainingSeconds: number;
  /** Reopens the active countdown toast without sending another request. */
  showWaitToast: () => void;
};

/** Shared one-second countdown used by auth and account forms after HTTP 429. */
export function useRateLimitWait(limit: RateLimitWait | null | undefined, busy = false): RateLimitWaitState {
  const retryAt = limit?.retryAt ?? null;
  const deadlineKnown = limit?.deadlineKnown ?? false;
  const toastId = useId();
  const instance = useRef(0);
  // Sonner keeps exiting items mounted. A new refusal must never reuse their IDs.
  const countdownId = useCallback(() => `${toastId}-${retryAt}-${instance.current}`, [toastId, retryAt]);
  const doneId = `${toastId}-${retryAt}-done`;
  const [now, setNow] = useState(() => Date.now());
  const dismissed = useRef<number | null>(null);
  // The success toast is emitted only when a countdown was actually visible in this mount.
  const shownDeadline = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (retryAt === null) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);

      if (current < retryAt) {
        timer = setTimeout(tick, Math.min(1000, Math.max(50, retryAt - current)));
      }
    };
    tick();

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [retryAt]);

  const remainingMs = retryAt === null ? 0 : retryAt - now;
  const active = remainingMs > 0;
  const remainingSeconds = active ? Math.ceil(remainingMs / 1000) : 0;

  const showWaitToast = useCallback(() => {
    if (retryAt === null) {
      return;
    }

    const remaining = retryAt - Date.now();

    if (remaining <= 0) {
      return;
    }

    dismissed.current = null;
    const currentLimit = { retryAt, deadlineKnown };
    toast.error(rateLimitToastMessage(currentLimit), {
      id: countdownId(),
      description: rateLimitTimerText(currentLimit, Math.ceil(remaining / 1000)),
      descriptionClassName: 'auth-rate-limit-toast__wait',
      className: 'auth-rate-limit-toast',
      duration: Infinity,
      closeButton: true,
      onDismiss: () => {
        // A dismissed Sonner item remains mounted during its exit transition.
        if (dismissed.current !== retryAt) {
          instance.current++;
        }

        dismissed.current = retryAt;
      },
    });
  }, [retryAt, deadlineKnown, countdownId]);

  useEffect(() => {
    if (retryAt === null) {
      shownDeadline.current = null;
      dismissed.current = null;

      return;
    }

    if (active) {
      shownDeadline.current = retryAt;

      if (dismissed.current !== retryAt) {
        showWaitToast();
      }

      return;
    }

    if (shownDeadline.current !== retryAt) {
      return;
    }

    toast.dismiss(countdownId());

    if (busy) {
      return;
    }

    shownDeadline.current = null;
    toast.success('Можно попробовать снова.', {
      id: doneId,
      closeButton: true,
    });
  }, [active, remainingSeconds, retryAt, showWaitToast, doneId, countdownId, busy]);

  useEffect(
    () => () => {
      toast.dismiss(countdownId());
      toast.dismiss(doneId);
    },
    [doneId, countdownId],
  );

  return { active, remainingSeconds, showWaitToast };
}

/** Title announced once when the limit appears (the timer lives in the toast description). */
export function rateLimitToastMessage(limit: RateLimitWait): string {
  return limit.deadlineKnown ? 'Слишком много попыток.' : `Слишком много попыток. ${rateLimitReason(limit)}`;
}

/** Stable reason announced once when the limit appears (never changes every second). */
export function rateLimitReason(limit: RateLimitWait): string {
  return limit.deadlineKnown
    ? 'Повторить можно после окончания ожидания.'
    : 'Срок ожидания неизвестен — сервер не указал, когда можно повторить.';
}

/** Countdown text shown in the toast, outside live regions so screen readers do not hear each tick. */
export function rateLimitTimerText(limit: RateLimitWait, remainingSeconds: number): string {
  return limit.deadlineKnown
    ? `Осталось ждать: ${remainingSeconds} с.`
    : `Пауза перед ручной попыткой: ${remainingSeconds} с.`;
}
