import { parseGitHubCommitUrl } from '../github/github-commit-reference.js';
import {
  GITHUB_REPORT_BYTES,
  GITHUB_SCAN_SCOPE,
  GITHUB_SCAN_STAGES,
  parseGitHubScanOutcome,
  type GitHubScan,
  type GitHubScanOutcome,
  type GitHubScanSummary,
} from '../github/github-report.js';
import type { Job, LedgerQueries, ScanIdentity, ScanSummaryRow } from './ledger-scans.js';

export const GITHUB_REGISTRY = 'github.com';
export const GITHUB_PLATFORM = 'source';
export const GITHUB_CHECKS = '[]';

export function insertGitHubScan(
  db: LedgerQueries,
  scanId: string,
  subject: string,
  key: string,
  repository: string,
  commitSha: string,
): void {
  db.prepare(
    `INSERT INTO scans (id,subject,idempotency_key,registry,repository,digest,platform,state,checks,scope)
        VALUES (?,?,?,?,?,?,?,'queued',?,?)`,
  ).run(
    scanId,
    subject,
    key,
    GITHUB_REGISTRY,
    repository,
    commitSha,
    GITHUB_PLATFORM,
    GITHUB_CHECKS,
    GITHUB_SCAN_SCOPE,
  );
}

export function storedGitHubCommitUrl(target: ScanIdentity & { checks: string }): string {
  const url = `https://${target.registry}/${target.repository}/commit/${target.digest}`;

  if (
    target.registry !== GITHUB_REGISTRY ||
    target.platform !== GITHUB_PLATFORM ||
    target.checks !== GITHUB_CHECKS ||
    parseGitHubCommitUrl(url)?.url !== url
  ) {
    throw new TypeError('Invalid stored GitHub scan target');
  }

  return url;
}

export function githubScanSummary(row: ScanSummaryRow): GitHubScanSummary {
  if (row.createdAt === null) {
    throw new TypeError('Invalid GitHub scan creation date');
  }

  return {
    scanId: row.scanId,
    commitUrl: storedGitHubCommitUrl(row),
    state: row.state,
    createdAt: row.createdAt,
  };
}

export function decodeGitHubScanOutcome(body: string, commitUrl: string): GitHubScanOutcome {
  if (Buffer.byteLength(body) > GITHUB_REPORT_BYTES) {
    throw new TypeError('Invalid GitHub scan result size');
  }

  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    throw new TypeError('Invalid GitHub scan result');
  }

  return parseGitHubScanOutcome(value, commitUrl);
}

export function githubTerminalState(outcome: GitHubScanOutcome): 'completed' | 'partial' | 'failed' {
  if ('failureCode' in outcome) {
    return 'failed';
  }

  const { omittedFiles, dependencies, vulnerabilities, secrets, configuration } = outcome.report;

  return omittedFiles === 0 &&
    [dependencies, vulnerabilities, secrets, configuration].every((check) => check.outcome === 'checked')
    ? 'completed'
    : 'partial';
}

export type GitHubScanRow = ScanSummaryRow & {
  report: string | null;
  reportAttempt: number | null;
  attempts: number | null;
  deliveredAt: string | null;
  latestEvent: string | null;
  latestEventAt: string | null;
};

export function storedGitHubScan(row: GitHubScanRow): GitHubScan {
  const summary = githubScanSummary(row);

  if (row.state === 'queued' || row.state === 'running' || row.state === 'cancelled') {
    if (row.report !== null) {
      throw new TypeError('Unexpected stored GitHub scan result');
    }

    // A claim's plain 'running' event resets the previous attempt's stage.
    const stage =
      row.state === 'running'
        ? GITHUB_SCAN_STAGES.find((stage) => row.latestEvent === `github:${stage}`)
        : undefined;

    return stage === undefined
      ? summary
      : {
          ...summary,
          stage,
          ...(row.latestEventAt === null ? {} : { stageUpdatedAt: row.latestEventAt }),
        };
  }

  if (row.report === null || row.reportAttempt !== row.attempts || row.deliveredAt === null) {
    throw new TypeError('Invalid stored GitHub scan attempt');
  }

  const outcome = decodeGitHubScanOutcome(row.report, summary.commitUrl);

  if (githubTerminalState(outcome) !== row.state) {
    throw new TypeError('Invalid stored GitHub scan state');
  }

  return { ...summary, ...outcome };
}

// Evaluate the lease at query time so a stage is only attached to a live attempt.
export function readOwnedGitHubScan(
  db: LedgerQueries,
  scanId: string,
  subject: string,
  clock: () => number,
): GitHubScan | undefined {
  const row = db
    .prepare<[number, string, string, string], GitHubScanRow>(
      `SELECT s.id AS scanId,s.registry,s.repository,s.digest,s.platform,s.checks,s.state,
      strftime('%Y-%m-%dT%H:%M:%fZ', s.created_at) AS createdAt,
      r.report,r.attempt AS reportAttempt,o.attempts,o.delivered_at AS deliveredAt,
      e.state AS latestEvent,strftime('%Y-%m-%dT%H:%M:%fZ', e.created_at) AS latestEventAt
      FROM scans s LEFT JOIN scan_archive_results r ON r.scan_id=s.id LEFT JOIN outbox o ON o.scan_id=s.id
      LEFT JOIN scan_events e ON s.state='running' AND o.delivered_at IS NULL
        AND o.lease_token IS NOT NULL AND o.lease_until>?
        AND e.seq=(SELECT seq FROM scan_events WHERE scan_id=s.id ORDER BY seq DESC LIMIT 1)
      WHERE s.id=? AND s.subject=? AND s.scope=?`,
    )
    .get(clock(), scanId, subject, GITHUB_SCAN_SCOPE);

  return row ? storedGitHubScan(row) : undefined;
}

// The caller verifies the attempt before this write and appends the terminal
// event in the same transaction. Derive the state from the serialized report.
export function saveGitHubOutcome(db: LedgerQueries, job: Job, outcome: GitHubScanOutcome) {
  const { scanId, attempts, leaseToken } = job;
  const commitUrl = storedGitHubCommitUrl(job);
  const body = JSON.stringify(parseGitHubScanOutcome(outcome, commitUrl));
  const terminal = githubTerminalState(decodeGitHubScanOutcome(body, commitUrl));

  const delivered = db
    .prepare(
      `UPDATE outbox SET delivered_at=CURRENT_TIMESTAMP,lease_until=NULL,lease_token=NULL
        WHERE scan_id=? AND attempts=? AND lease_token=? AND delivered_at IS NULL`,
    )
    .run(scanId, attempts, leaseToken);

  if (delivered.changes !== 1) {
    throw new Error('GitHub scan attempt mismatch');
  }

  db.prepare('INSERT INTO scan_archive_results(scan_id,attempt,report) VALUES (?,?,?)').run(
    scanId,
    attempts,
    body,
  );
  const changed = db
    .prepare(
      `UPDATE scans SET state=?,terminal_at=CURRENT_TIMESTAMP
        WHERE id=? AND state='running' AND scope=?`,
    )
    .run(terminal, scanId, GITHUB_SCAN_SCOPE);

  if (changed.changes !== 1) {
    throw new Error('GitHub scan state mismatch');
  }

  return { scanId, terminal };
}
