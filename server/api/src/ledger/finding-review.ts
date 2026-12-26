import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { publicVulnerabilityKind } from '../worker/public-image-evidence.js';
import type { VulnFinding } from '../worker/vuln-findings.js';
import type { VulnDataset } from './ledger-image-reports.js';

const MAX_REVISIONS = 20;
const MAX_REASON_BYTES = 1024;
const DAY_MS = 86_400_000;

export class FindingReviewError extends Error {
  constructor(readonly kind: 'unavailable' | 'not_found' | 'invalid' | 'stale' | 'limit') {
    super(kind);
  }
}

export type ReviewTarget = {
  scanId: string;
  findingId: string;
  digest: string;
  platform: string;
  checkedAt: string;
  snapshotKey: string;
};
type ReviewDecision = 'track' | 'exception';
type ReviewEvent = {
  revision: number;
  decision: ReviewDecision;
  reason: string;
  reviewOn: string;
  recordedAt: number;
};
type ReviewInput = Pick<ReviewEvent, 'decision' | 'reason' | 'reviewOn'> & {
  snapshotKey: string;
  expectedRevision: number;
};
const reviewFields = ['decision', 'expectedRevision', 'reason', 'reviewOn', 'snapshotKey'] as const;
export type FindingReview = {
  target: ReviewTarget;
  evaluatedAt: number;
  revision: number;
  state: 'unreviewed' | 'current' | 'due';
  history: ReviewEvent[];
};

export function validReviewIds(scanId: string, findingId: string): boolean {
  return (
    scanId.length === 36 &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(scanId) &&
    findingId.length === 69 &&
    /^vuln-[a-f0-9]{64}$/.test(findingId)
  );
}

export function isReviewableFinding(scanId: string, finding: VulnFinding): boolean {
  return (
    validReviewIds(scanId, finding.findingId) &&
    publicVulnerabilityKind(finding.cveId, finding.ecosystem) === 'cve'
  );
}

export type ReviewPinned = Pick<ReviewTarget, 'digest' | 'platform'> & {
  registry: string;
  repository: string;
};
type ReviewBasis = Omit<ReviewTarget, 'findingId' | 'snapshotKey'> & { hashPrefix: string };

function canonicalReviewTime(checkedAt: number | string): string | undefined {
  // SQLite CURRENT_TIMESTAMP is UTC, even though its legacy representation has no zone.
  const value =
    typeof checkedAt === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(checkedAt)
      ? `${checkedAt.replace(' ', 'T')}.000Z`
      : checkedAt;
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return undefined;
  }

  const canonical = date.toISOString();

  return typeof value === 'number' || value === canonical ? canonical : undefined;
}

export function findingReviewBasis(
  scanId: string,
  pinned: ReviewPinned | undefined,
  source: { archive: ArchiveScanReport } | { dataset: VulnDataset | undefined },
): { basis: ReviewBasis; findings: readonly VulnFinding[] } | undefined {
  if (!pinned) {
    return undefined;
  }

  const { registry, repository, digest, platform } = pinned;
  const image = `${registry}/${repository}@${digest}`;
  let stamp: number | string, evidence: readonly unknown[], findings: readonly VulnFinding[];

  if ('archive' in source) {
    const { receipt, scannerVersion, checkedAt, vuln } = source.archive;

    if (
      vuln?.outcome !== 'checked' ||
      receipt.registry !== registry ||
      receipt.repository !== repository ||
      receipt.digest !== digest ||
      receipt.platform !== platform
    ) {
      return undefined;
    }

    stamp = checkedAt;
    findings = vuln.findings;
    evidence = ['archive', receipt, scannerVersion, vuln.db, vuln.dbPolicy ?? null, vuln.os, vuln.node];
  } else {
    const { dataset } = source;

    if (
      dataset?.outcome !== 'checked' ||
      !dataset.checkedAt ||
      dataset.image !== image ||
      dataset.platform !== platform
    ) {
      return undefined;
    }

    stamp = dataset.checkedAt;
    findings = dataset.findings;
    evidence = ['dataset', image, dataset.scannerVersion, dataset.dbEvidence ?? null];
  }

  const checkedAt = canonicalReviewTime(stamp);

  if (!checkedAt) {
    return undefined;
  }

  // Serialize durable source metadata once, not the other findings or the public report projection.
  const hashPrefix = JSON.stringify(['finding-review-v2', scanId, digest, platform, checkedAt, evidence]);

  return { basis: { scanId, digest, platform, checkedAt, hashPrefix }, findings };
}

export function reviewTarget(
  { scanId, digest, platform, checkedAt, hashPrefix }: ReviewBasis,
  finding: VulnFinding,
): ReviewTarget {
  const snapshotKey = createHash('sha256')
    .update(hashPrefix)
    .update('\n')
    .update(JSON.stringify(finding))
    .digest('hex');

  return { scanId, findingId: finding.findingId, digest, platform, checkedAt, snapshotKey };
}

export function initFindingReviews(db: Database.Database): void {
  db.exec(`CREATE TABLE scan_finding_review_events (
    scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    finding_id TEXT NOT NULL,
    snapshot_key TEXT NOT NULL CHECK(length(snapshot_key) = 64 AND snapshot_key NOT GLOB '*[^0-9a-f]*'),
    revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND ${MAX_REVISIONS}),
    author_subject TEXT NOT NULL,
    decision TEXT NOT NULL CHECK(decision IN ('track','exception')),
    reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500 AND length(CAST(reason AS BLOB)) <= ${MAX_REASON_BYTES}),
    review_on TEXT NOT NULL,
    recorded_at INTEGER NOT NULL,
    PRIMARY KEY(scan_id, finding_id, snapshot_key, revision)
  ); PRAGMA user_version = 16;`);
}

function reviewMidnight(reviewOn: string): number {
  return Date.parse(`${reviewOn}T00:00:00.000Z`);
}

function parseReview(body: unknown, now: number): ReviewInput {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== reviewFields.length ||
    !reviewFields.every((key) => Object.hasOwn(body, key))
  ) {
    throw new FindingReviewError('invalid');
  }

  const { snapshotKey, expectedRevision, decision, reason, reviewOn } = body as Record<string, unknown>;

  if (
    typeof snapshotKey !== 'string' ||
    snapshotKey.length !== 64 ||
    /[^0-9a-f]/.test(snapshotKey) ||
    typeof expectedRevision !== 'number' ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0 ||
    (decision !== 'track' && decision !== 'exception') ||
    typeof reason !== 'string' ||
    Buffer.byteLength(reason) > MAX_REASON_BYTES ||
    !reason.trim() ||
    /[\p{Cc}\p{Cs}]/u.test(reason.replaceAll('\n', '')) ||
    typeof reviewOn !== 'string' ||
    reviewOn.length !== 10 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(reviewOn)
  ) {
    throw new FindingReviewError('invalid');
  }

  const reasonLength = [...reason].length;
  const midnight = reviewMidnight(reviewOn),
    today = Math.floor(now / DAY_MS) * DAY_MS;

  if (
    reasonLength < 5 ||
    reasonLength > 500 ||
    !Number.isFinite(midnight) ||
    new Date(midnight).toISOString().slice(0, 10) !== reviewOn ||
    midnight < today + DAY_MS ||
    midnight > today + 90 * DAY_MS
  ) {
    throw new FindingReviewError('invalid');
  }

  return { snapshotKey, expectedRevision, decision, reason, reviewOn };
}

function readHistory(db: Database.Database, target: ReviewTarget): ReviewEvent[] {
  return db
    .prepare(
      `SELECT revision, decision, reason, review_on AS reviewOn, recorded_at AS recordedAt
    FROM scan_finding_review_events WHERE scan_id = ? AND finding_id = ? AND snapshot_key = ? ORDER BY revision`,
    )
    .all(target.scanId, target.findingId, target.snapshotKey) as ReviewEvent[];
}

function reviewView(target: ReviewTarget, evaluatedAt: number, history: ReviewEvent[]): FindingReview {
  const latest = history.at(-1);

  return {
    target,
    evaluatedAt,
    revision: latest?.revision ?? 0,
    state: !latest ? 'unreviewed' : evaluatedAt >= reviewMidnight(latest.reviewOn) ? 'due' : 'current',
    history,
  };
}

export function readFindingReview(db: Database.Database, target: ReviewTarget, now: number): FindingReview {
  return reviewView(target, now, readHistory(db, target));
}

// The caller resolves the durable target and holds a write transaction through this comparison and insert.
export function appendFindingReview(
  db: Database.Database,
  target: ReviewTarget,
  subject: string,
  body: unknown,
  now: number,
): FindingReview {
  const input = parseReview(body, now);

  if (input.snapshotKey !== target.snapshotKey) {
    throw new FindingReviewError('stale');
  }

  const history = readHistory(db, target);
  const previous = history.at(-1)?.revision ?? 0;

  if (input.expectedRevision !== previous) {
    throw new FindingReviewError('stale');
  }

  const { decision, reason, reviewOn } = input,
    revision = previous + 1;

  // Reserve the last slot so an exception can always be superseded by track.
  if (revision > MAX_REVISIONS || (revision === MAX_REVISIONS && decision !== 'track')) {
    throw new FindingReviewError('limit');
  }

  db.prepare(
    `INSERT INTO scan_finding_review_events
    (scan_id, finding_id, snapshot_key, revision, author_subject, decision, reason, review_on, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    target.scanId,
    target.findingId,
    target.snapshotKey,
    revision,
    subject,
    decision,
    reason,
    reviewOn,
    now,
  );
  history.push({ revision, decision, reason, reviewOn, recordedAt: now });

  return reviewView(target, now, history);
}
