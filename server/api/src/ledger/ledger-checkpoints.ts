import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ARCHIVE_CHECKS, type ScanCheck } from '../scans/scan-checks.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { jsonBytes } from '../worker/vuln-advisory.js';
import { fitArchiveAdvisories, MAX_ARCHIVE_REPORT_BYTES } from './ledger-archive.js';
import type { Job, LedgerQueries } from './ledger-scans.js';

const MAX_CHECKPOINT_IDENTITY_BYTES = 4096;
const MAX_CHECKPOINT_BODY_BYTES = 2_000_000;
const MAX_CONFIG_CHECKPOINT_BYTES = 16_384;

export type CheckpointRow = {
  check: ScanCheck;
  kind: 'combined' | 'archive' | 'config';
  identity: string;
  body: string;
  hash: string;
  committedAt: number;
};

function checkpointHash(
  identity: string,
  check: ScanCheck,
  kind: CheckpointRow['kind'],
  committedAt: number,
  body: string,
) {
  return createHash('sha256')
    .update(JSON.stringify([identity, check, kind, committedAt, body]))
    .digest('hex');
}

// The ledger validates the job, lease and check-specific payload in its transaction.
// The on-disk envelope always binds the original owner, attempt and commit time.
export function insertCheckpoint(
  db: LedgerQueries,
  subject: string,
  job: Job,
  check: ScanCheck,
  kind: CheckpointRow['kind'],
  payload: unknown,
  committedAt: number,
): void {
  const identity = JSON.stringify({ subject, job });
  const body = JSON.stringify(payload);
  const bodyLimit = kind === 'config' ? MAX_CONFIG_CHECKPOINT_BYTES : MAX_CHECKPOINT_BODY_BYTES;

  if (Buffer.byteLength(identity) > MAX_CHECKPOINT_IDENTITY_BYTES || Buffer.byteLength(body) > bodyLimit) {
    throw new TypeError('Checkpoint size exceeded');
  }

  const hash = checkpointHash(identity, check, kind, committedAt, body);
  db.prepare(
    `INSERT INTO scan_checkpoints(scan_id,attempt,lease_token,check_name,kind,identity,body,evidence_hash,committed_at)
        VALUES (?,?,?,?,?,?,?,?,?)`,
  ).run(job.scanId, job.attempts, job.leaseToken, check, kind, identity, body, hash, committedAt);
}

export function readAttemptCheckpoints(db: LedgerQueries, scanId: string): CheckpointRow[] {
  return db
    .prepare<[string], CheckpointRow>(
      `SELECT c.check_name AS 'check',c.kind,c.identity,c.body,c.evidence_hash AS hash,c.committed_at AS committedAt
      FROM scan_checkpoints c JOIN outbox o ON o.scan_id=c.scan_id
      WHERE c.scan_id=? AND c.attempt=o.attempts AND c.lease_token=o.lease_token AND o.lease_until IS NOT NULL
      AND o.delivered_at IS NULL ORDER BY c.check_name`,
    )
    .all(scanId);
}

export function checkpointIdentity(row: CheckpointRow): { subject: string; job: Job } {
  if (
    Buffer.byteLength(row.identity) > MAX_CHECKPOINT_IDENTITY_BYTES ||
    Buffer.byteLength(row.body) > MAX_CHECKPOINT_BODY_BYTES ||
    row.hash !== checkpointHash(row.identity, row.check, row.kind, row.committedAt, row.body)
  ) {
    throw new TypeError('Invalid stored checkpoint');
  }

  return JSON.parse(row.identity);
}

export function fitArchiveCheckpoint(rows: CheckpointRow[], payload: ArchiveScanReport): ArchiveScanReport {
  const reports = rows
    .filter((row) => row.kind === 'archive')
    .map((row) => JSON.parse(row.body) as ArchiveScanReport);
  const { report: part } = fitArchiveAdvisories(payload, MAX_ARCHIVE_REPORT_BYTES, (candidate) =>
    jsonBytes(mergeArchiveCheckpoints([...reports, candidate], false)),
  );
  mergeArchiveCheckpoints([...reports, part]);

  return part;
}

export function mergeArchiveCheckpoints(reports: ArchiveScanReport[], enforceSize = true): ArchiveScanReport {
  const report = { ...reports[0], metrics: { ...reports[0].metrics } };
  for (const part of reports.slice(1)) {
    if (!isDeepStrictEqual(report.receipt, part.receipt) || report.scannerVersion !== part.scannerVersion) {
      throw new TypeError('Mixed archive checkpoint identity');
    }

    for (const check of ARCHIVE_CHECKS) {
      if (part[check]) {
        Object.assign(report, { [check]: part[check] });
      }
    }
    for (const key of Object.keys(report.metrics) as Array<keyof typeof report.metrics>) {
      report.metrics[key] = Math.max(report.metrics[key], part.metrics[key]);
    }
  }
  // The single archive completion timestamp must remain the CVE evidence timestamp.
  report.checkedAt = (reports.find((part) => part.vuln) ?? reports[reports.length - 1]).checkedAt;

  if (enforceSize && jsonBytes(report) > MAX_ARCHIVE_REPORT_BYTES) {
    throw new TypeError('Checkpoint archive size exceeded');
  }

  return report;
}
