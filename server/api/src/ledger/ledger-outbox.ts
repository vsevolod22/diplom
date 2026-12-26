import { CONFIG_LOAD_MS } from '../oci/pinned-image-config.js';
import { canonicalChecks } from '../scans/scan-checks.js';
import type { Job, LedgerQueries, ScanTargetRow } from './ledger-scans.js';

type ClaimRow = ScanTargetRow & Pick<Job, 'scanId' | 'attempts'>;

export function parallelArchiveCandidate(row: ClaimRow): boolean {
  const checks = canonicalChecks(row.checks);

  return (
    row.scope === 'image' &&
    row.registry === 'registry-1.docker.io' &&
    row.platform === 'linux/amd64' &&
    /^sha256:[a-f0-9]{64}$/.test(row.digest) &&
    !!checks &&
    (row.repository !== 'library/alpine' || checks.includes('vuln'))
  );
}

// ScanLedger owns the transaction and policy checks. Never filter by scope here:
// a worker that cannot process the FIFO head must leave the entire queue alone.
export function nextClaim(db: LedgerQueries, now: number) {
  return db
    .prepare<[number, number], ClaimRow>(
      `SELECT s.id AS scanId, s.registry, s.repository, s.digest, s.platform, s.checks, s.scope, o.attempts
        FROM outbox o JOIN scans s ON s.id = o.scan_id
        WHERE s.state IN ('queued','running') AND o.delivered_at IS NULL
          AND o.next_run_at <= ? AND (o.lease_until IS NULL OR o.lease_until <= ?)
        ORDER BY s.created_at, s.id LIMIT 1`,
    )
    .get(now, now);
}

function clearCheckpoints(db: LedgerQueries, scanId: string): void {
  db.prepare('DELETE FROM scan_checkpoints WHERE scan_id=?').run(scanId);
}

export function claimAttempt(
  db: LedgerQueries,
  row: ClaimRow,
  leaseToken: string,
  options: { now: number; leaseMs: number; archiveLeaseMs?: number; publicImagePolicy: boolean },
): void {
  const { now, leaseMs, archiveLeaseMs, publicImagePolicy } = options;
  const requested = canonicalChecks(row.checks);
  const archive =
    row.scope === 'image' &&
    (row.repository !== 'library/alpine' || (publicImagePolicy && requested?.includes('vuln')));
  const duration = archive && archiveLeaseMs ? Math.max(leaseMs, archiveLeaseMs) : leaseMs;
  const configAllowance = requested?.includes('config') ? CONFIG_LOAD_MS + 1000 : 0;

  // A replacement claim never inherits the previous attempt's partial coverage.
  clearCheckpoints(db, row.scanId);
  db.prepare(
    'UPDATE outbox SET lease_until = ?, lease_token = ?, attempts = attempts + 1 WHERE scan_id = ?',
  ).run(now + duration + configAllowance, leaseToken, row.scanId);
  db.prepare("UPDATE scans SET state = 'running' WHERE id = ?").run(row.scanId);
}

export function runningAttempt(db: LedgerQueries, scanId: string, attempts: number) {
  return db
    .prepare<[string, number], Job & { subject: string }>(
      `SELECT s.subject,s.id AS scanId,s.registry,s.repository,s.digest,s.platform,s.checks,s.scope,o.attempts,o.lease_token AS leaseToken
      FROM scans s JOIN outbox o ON o.scan_id=s.id WHERE s.id=? AND s.state='running'
      AND o.attempts=? AND o.delivered_at IS NULL AND o.lease_until IS NOT NULL`,
    )
    .get(scanId, attempts);
}

export function attemptLease(db: LedgerQueries, scanId: string, attempts: number, leaseToken: string) {
  return db
    .prepare<[string, number, string], { leaseUntil: number }>(
      `SELECT o.lease_until AS leaseUntil FROM outbox o JOIN scans s ON s.id=o.scan_id
      WHERE s.id=? AND s.state='running' AND o.attempts=? AND o.delivered_at IS NULL
      AND o.lease_token=? AND o.lease_until IS NOT NULL`,
    )
    .get(scanId, attempts, leaseToken);
}

// These transitions run after the caller has checked the exact lease token.
export function markAttemptDelivered(db: LedgerQueries, scanId: string, attempts: number) {
  return db
    .prepare(
      `UPDATE outbox SET delivered_at = CURRENT_TIMESTAMP, lease_until = NULL, lease_token = NULL
        WHERE scan_id = ? AND attempts = ? AND delivered_at IS NULL
          AND EXISTS (SELECT 1 FROM scans WHERE id = ? AND state = 'running')`,
    )
    .run(scanId, attempts, scanId);
}

export function rescheduleAttempt(
  db: LedgerQueries,
  scanId: string,
  attempts: number,
  nextRunAt: number,
): boolean {
  const result = db
    .prepare(
      `UPDATE outbox SET lease_until = NULL, lease_token = NULL, next_run_at = ?
        WHERE scan_id = ? AND attempts = ? AND delivered_at IS NULL
          AND EXISTS (SELECT 1 FROM scans WHERE id = ? AND state = 'running')`,
    )
    .run(nextRunAt, scanId, attempts, scanId);

  if (result.changes === 1) {
    clearCheckpoints(db, scanId);
  }

  return result.changes === 1;
}
