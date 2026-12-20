import { isDeepStrictEqual } from 'node:util';

// Runner-only: independent GETs can see a durable checkpoint before the UI's 2s poll.
// Retry only that bounded observation race; fabricated percentages remain hard failures.
export function compareActiveObservation(before, dom, after, checks, labels, domLagMs = 0) {
  if (
    before.state !== after.state ||
    dom.state !== before.state ||
    !isDeepStrictEqual(before.progress, after.progress)
  ) {
    return { kind: 'retry', reason: 'snapshot-changed' };
  }

  if (before.percent !== null || dom.value !== null || !dom.hasBar || dom.fabricatedPercent) {
    return { kind: 'invalid', reason: 'non-indeterminate-native-progress' };
  }

  if (
    !isDeepStrictEqual(before.checks, checks) ||
    !isDeepStrictEqual(
      dom.checks.map((item) => item.label),
      labels,
    )
  ) {
    return { kind: 'invalid', reason: 'check-selection-mismatch' };
  }

  const outcomes =
    before.progress?.outcomes ??
    Object.fromEntries(checks.map((check) => [check, before.perCheck?.[check]?.outcome ?? null]));

  if (
    !isDeepStrictEqual(
      dom.checks.map((item) => item.outcome),
      checks.map((check) => outcomes[check] ?? 'unknown'),
    )
  ) {
    return domLagMs > 6000
      ? { kind: 'invalid', reason: 'outcomes-did-not-catch-up' }
      : { kind: 'retry', reason: 'awaiting-ui-poll' };
  }

  return { kind: 'observed', reason: 'same-current-evidence' };
}
