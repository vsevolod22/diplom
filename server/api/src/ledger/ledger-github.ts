import { parseGitHubCommitUrl } from '../github/github-commit-reference.js';
import {
  GITHUB_REPORT_BYTES,
  GITHUB_SCAN_STAGES,
  parseGitHubScanOutcome,
  type GitHubScan,
  type GitHubScanOutcome,
  type GitHubScanSummary,
} from '../github/github-report.js';
import type { ScanIdentity, ScanSummaryRow } from './ledger-scans.js';

export const GITHUB_REGISTRY = 'github.com';
export const GITHUB_PLATFORM = 'source';
export const GITHUB_CHECKS = '[]';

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
