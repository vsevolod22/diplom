import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import type { LedgerQueries } from './ledger-scans.js';

const SUBJECT_ACTIVE_LIMIT = 3;
const GLOBAL_ACTIVE_LIMIT = 30;
const SUBJECT_MINUTE_LIMIT = 6;
const GITHUB_SUBJECT_ACTIVE_LIMIT = 2;
const GITHUB_GLOBAL_ACTIVE_LIMIT = 20;

type CountRow = { n: number };

export class AdmissionLimited extends Error {
  constructor(
    readonly retryAfterSeconds?: number,
    readonly reason: 'account-minute' | 'account-active' | 'github-active' | 'capacity' = 'capacity',
  ) {
    super();
  }
}

// Image and GitHub scans share the same active slots and per-minute window.
// Check the account first so global saturation cannot mask a per-account limit.
export function checkScanCapacity(db: LedgerQueries, subject: string): void {
  const ownQuery = `SELECT count(*) AS n FROM scans WHERE subject = ? AND state IN ('queued','running')`;
  const own = db.prepare<[string], CountRow>(ownQuery).get(subject)!;

  if (own.n >= SUBJECT_ACTIVE_LIMIT) {
    throw new AdmissionLimited(undefined, 'account-active');
  }

  const active = db
    .prepare<[], CountRow>("SELECT count(*) AS n FROM scans WHERE state IN ('queued','running')")
    .get()!;

  if (active.n >= GLOBAL_ACTIVE_LIMIT) {
    throw new AdmissionLimited();
  }
}

export function checkGitHubCapacity(db: LedgerQueries, subject: string): void {
  const active = db
    .prepare<[string, string], { total: number; own: number }>(
      `SELECT count(*) AS total, count(*) FILTER (WHERE subject = ?) AS own
        FROM scans WHERE scope = ? AND state IN ('queued','running')`,
    )
    .get(subject, GITHUB_SCAN_SCOPE)!;

  if (active.own >= GITHUB_SUBJECT_ACTIVE_LIMIT) {
    throw new AdmissionLimited(undefined, 'github-active');
  }

  if (active.total >= GITHUB_GLOBAL_ACTIVE_LIMIT) {
    throw new AdmissionLimited();
  }
}

// Caller holds the transaction. An image attempt is charged before registry I/O;
// GitHub charges only a newly accepted request inside its enqueue transaction.
export function chargeAttempt(db: LedgerQueries, subject: string, now: number): void {
  const minute = Math.floor(now / 60_000);
  const query = 'SELECT count AS n FROM admission_windows WHERE subject = ? AND minute = ?';
  const used = db.prepare<[string, number], CountRow>(query).get(subject, minute)?.n ?? 0;

  if (used >= SUBJECT_MINUTE_LIMIT) {
    throw new AdmissionLimited(Math.ceil(((minute + 1) * 60_000 - now) / 1000), 'account-minute');
  }

  db.prepare(
    `INSERT INTO admission_windows (subject,minute,count) VALUES (?,?,1)
      ON CONFLICT(subject,minute) DO UPDATE SET count = count + 1`,
  ).run(subject, minute);
}
