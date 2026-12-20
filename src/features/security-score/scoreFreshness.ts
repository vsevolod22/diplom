import { validateCveMetadata } from '@/shared/api/scans/cveDbMetadata';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

const DAY = 86_400_000;
export const MAX_CHECK_AGE_DAYS = 14;
export const MAX_DB_AGE_HOURS = 24;

export type FreshnessIssue =
  | 'check-time-unknown'
  | 'check-too-old'
  | 'db-freshness-unknown'
  | 'db-stale'
  | 'db-expired';

type Freshness = { issue?: FreshnessIssue; nextChangeAt?: number };
type CheckResult = NonNullable<NonNullable<ScanStatus['perCheck']>['vuln']>;

function utcTime(value: string | undefined) {
  if (!value) {
    return null;
  }

  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(value);

  if (!match) {
    return null;
  }

  const milliseconds = Date.parse(value);

  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0, 19) !== match[1]) {
    return null;
  }

  // The evaluator's clock is in whole milliseconds; publication can have sub-ms precision.
  return { milliseconds, ceil: milliseconds + (/[1-9]/.test(match[2]?.slice(3) ?? '') ? 1 : 0) };
}

export function checkFreshness(checkedAt: string | undefined, asOf: number): Freshness {
  const time = utcTime(checkedAt);

  if (!time || !Number.isSafeInteger(asOf)) {
    return { issue: 'check-time-unknown' };
  }

  if (asOf < time.ceil) {
    return { issue: 'check-time-unknown', nextChangeAt: time.ceil };
  }

  const nextChangeAt = time.milliseconds + MAX_CHECK_AGE_DAYS * DAY + 1;

  return asOf >= nextChangeAt ? { issue: 'check-too-old' } : { nextChangeAt };
}

export function dbFreshness(result: CheckResult, asOf: number): Freshness {
  const { checkedAt, db, dbPolicy, resultContractVersion, usableUntil, workerCheckedAt } = result;

  if (
    !checkedAt ||
    !db ||
    !dbPolicy ||
    resultContractVersion !== 2 ||
    !usableUntil ||
    workerCheckedAt === undefined ||
    !validateCveMetadata({ checkedAt, db, dbPolicy, resultContractVersion, usableUntil, workerCheckedAt })
  ) {
    return { issue: 'db-freshness-unknown' };
  }

  if (!Number.isSafeInteger(asOf) || asOf < dbPolicy.evaluatedAt) {
    return { issue: 'db-freshness-unknown', nextChangeAt: dbPolicy.evaluatedAt };
  }

  // The saved wire policy validates these UTC timestamps before they reach this calculation.
  const expiredAt = Date.parse(usableUntil) + 1;
  const overdueAt = utcTime(db.nextUpdate)?.ceil ?? Date.parse(db.nextUpdate);
  const oldAt = Date.parse(db.updatedAt) + (MAX_DB_AGE_HOURS / 24) * DAY + 1;

  if (asOf >= expiredAt) {
    return { issue: 'db-expired' };
  }

  if (dbPolicy.status === 'stale-but-usable' || asOf >= Math.min(overdueAt, oldAt)) {
    return { issue: 'db-stale', nextChangeAt: expiredAt };
  }

  return { nextChangeAt: Math.min(overdueAt, oldAt, expiredAt) };
}
