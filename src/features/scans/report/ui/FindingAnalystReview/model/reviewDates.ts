import { useEffect } from 'react';
import type { View } from './reviewState';

const UTC_DAY_MS = 86_400_000;

export function serverNow(evaluatedAt: number, receivedAt: number) {
  // Use elapsed time, not the user's wall clock or timezone.
  return evaluatedAt + Math.max(0, performance.now() - receivedAt);
}

export function utcMidnight(timestamp: number) {
  return Math.floor(timestamp / UTC_DAY_MS) * UTC_DAY_MS;
}

export function utcDateAfter(day: number, days: number) {
  return new Date(day + days * UTC_DAY_MS).toISOString().slice(0, 10);
}

export function reviewDateRange(day: number) {
  return { min: utcDateAfter(day, 1), max: utcDateAfter(day, 90) };
}

export function validReviewDate(value: string, { min, max }: ReturnType<typeof reviewDateRange>) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < min || value > max) {
    return false;
  }

  const midnight = Date.parse(`${value}T00:00:00Z`);

  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === value;
}

export function receiptTime(evaluatedAt: number, requestedAt: number, previous: View) {
  // Count the full round trip conservatively: even the first response may cross UTC midnight in transit.
  const receivedAt = performance.now();
  const upperBound = evaluatedAt + Math.max(0, receivedAt - requestedAt);
  const serverAtReceipt = previous.review
    ? Math.max(upperBound, serverNow(previous.serverAtReceipt, previous.receivedAt))
    : upperBound;

  return { serverAtReceipt, receivedAt };
}

export function useReviewMidnight(
  open: boolean,
  { review, serverAtReceipt, receivedAt }: View,
  setDay: (day: number) => void,
) {
  useEffect(() => {
    if (!open || !review) {
      return;
    }

    let timer: ReturnType<typeof setTimeout>;
    function updateDay() {
      const now = serverNow(serverAtReceipt, receivedAt);
      const midnight = utcMidnight(now);
      setDay(midnight);
      timer = setTimeout(updateDay, Math.ceil(midnight + UTC_DAY_MS - now));
    }

    updateDay();

    return () => clearTimeout(timer);
  }, [open, review, serverAtReceipt, receivedAt, setDay]);
}
