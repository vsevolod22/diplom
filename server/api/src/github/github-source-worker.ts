import { createHash } from 'node:crypto';
import type { Job, ScanLedger } from '../ledger/ledger.js';
import type { VulnScanOptions } from '../worker/vuln-worker.js';
import { parseGitHubCommitUrl, type GitHubCommitReference } from './github-commit-reference.js';
import { inspectGitHubDependencies } from './github-dependency-checks.js';
import {
  GITHUB_REPORT_BYTES, parseGitHubScanOutcome, type GitHubScanOutcome, type GitHubScanStage, type GitHubSourceReport,
  type GitHubStaticResult,
} from './github-report.js';
import { readGitHubSourceArchive } from './github-source-archive.js';
import { inspectGitHubSourceFiles } from './github-static-checks.js';
import { fetchGitHubCommitArchive, GitHubScanError } from './github-transport.js';

type SourceScanStage = Exclude<GitHubScanStage, 'saving'>;
type SourceScanOptions = {
  signal: AbortSignal;
  vuln?: Omit<VulnScanOptions, 'timeoutMs' | 'signal'>;
  onStage?: (stage: SourceScanStage) => void;
};

export function fitGitHubReport(report: GitHubSourceReport): GitHubSourceReport {
  let excessBytes = Buffer.byteLength(JSON.stringify({ report })) - GITHUB_REPORT_BYTES;
  if (excessBytes <= 0) return report;

  // Keep findings ahead of inventory rows when the shared report cap applies.
  // Removing a row frees its JSON bytes and the preceding comma, when present.
  const sections = [
    { check: report.dependencies, rows: report.dependencies.packages },
    { check: report.vulnerabilities, rows: report.vulnerabilities.findings },
    { check: report.secrets, rows: report.secrets.findings },
    { check: report.configuration, rows: report.configuration.findings },
  ];
  for (const { check, rows } of sections) {
    if (excessBytes <= 0) break;
    if (rows.length === 0) continue;
    excessBytes += 'partial'.length - check.outcome.length;
    check.outcome = 'partial';
    while (excessBytes > 0 && rows.length > 0) {
      const row = rows.pop();
      excessBytes -= Buffer.byteLength(JSON.stringify(row)) + (rows.length > 0 ? 1 : 0);
    }
  }
  if (excessBytes > 0) throw new GitHubScanError('SOURCE_SCAN_FAILED');
  return report;
}

function staticReport(result: GitHubStaticResult, missedInput: boolean): GitHubStaticResult {
  const outcome = missedInput && result.outcome !== 'failed' ? 'partial' : result.outcome;
  return { ...result, outcome, findings: [...result.findings] };
}

export async function scanGitHubCommit(
  reference: GitHubCommitReference,
  options: SourceScanOptions,
  fetchArchive = fetchGitHubCommitArchive,
): Promise<GitHubScanOutcome> {
  const startStage = (stage: SourceScanStage) => {
    options.signal.throwIfAborted();
    options.onStage?.(stage);
  };
  startStage('download');
  const archive = await fetchArchive(reference, options.signal);
  startStage('inspection');
  const archiveSha256 = createHash('sha256').update(archive).digest('hex');
  let snapshot: ReturnType<typeof readGitHubSourceArchive>;
  try {
    snapshot = readGitHubSourceArchive(archive, reference.commitSha);
  } catch {
    throw new GitHubScanError('GITHUB_ARCHIVE_UNSUPPORTED');
  }
  startStage('analysis');
  const staticChecks = inspectGitHubSourceFiles(snapshot.files);
  const { dependencies, vulnerabilities } = await inspectGitHubDependencies(snapshot.files, options);
  options.signal.throwIfAborted();
  const { missedChecks } = snapshot;
  const report: GitHubSourceReport = {
    version: 1,
    commitUrl: reference.url,
    archiveSha256,
    checkedAt: new Date().toISOString(),
    trackedFiles: snapshot.trackedFiles,
    inspectedFiles: snapshot.files.length,
    omittedFiles: snapshot.omittedFiles,
    dependencies: {
      ...dependencies,
      outcome: missedChecks.dependencies && dependencies.outcome === 'checked' ? 'partial' : dependencies.outcome,
      packages: [...dependencies.packages],
    },
    vulnerabilities: {
      ...vulnerabilities,
      outcome: missedChecks.dependencies && vulnerabilities.outcome === 'checked' ? 'partial' : vulnerabilities.outcome,
      findings: [...vulnerabilities.findings],
    },
    secrets: staticReport(staticChecks.secrets, missedChecks.secrets),
    configuration: staticReport(staticChecks.configuration, missedChecks.configuration),
  };
  return parseGitHubScanOutcome({ report: fitGitHubReport(report) }, reference.url);
}

export async function consumeGitHubScan(
  ledger: ScanLedger,
  job: Job,
  options: { signal?: AbortSignal; vuln?: SourceScanOptions['vuln']; enabled: boolean },
  runner = scanGitHubCommit,
): Promise<void> {
  if (options.signal?.aborted) return;
  const reference = parseGitHubCommitUrl(`https://github.com/${job.repository}/commit/${job.digest}`);
  // An expired lease can recover once after a worker interruption.
  if (!options.enabled || !reference || job.registry !== 'github.com' || job.platform !== 'source' || job.attempts > 2) {
    ledger.finishGitHubScan(job, { failureCode: 'SOURCE_SCAN_FAILED' });
    return;
  }
  const cancelled = new AbortController();
  const signal = AbortSignal.any([
    cancelled.signal, AbortSignal.timeout(175_000), ...(options.signal ? [options.signal] : []),
  ]);
  const checkLease = () => {
    try {
      if (!ledger.checkpointActive(job)) cancelled.abort();
    } catch {
      cancelled.abort();
    }
  };
  const publishStage = (stage: GitHubScanStage): boolean => {
    try {
      if (ledger.setGitHubScanStage(job, stage)) return true;
    } catch {
      // Leave the claim recoverable on lease expiry if progress storage is unavailable.
    }
    cancelled.abort();
    return false;
  };
  checkLease();
  if (signal.aborted) return;
  const timer = setInterval(checkLease, 250);
  try {
    let outcome: GitHubScanOutcome;
    try {
      outcome = await runner(reference, {
        signal,
        vuln: options.vuln,
        onStage: stage => {
          if (!signal.aborted) publishStage(stage);
          signal.throwIfAborted();
        },
      });
      signal.throwIfAborted();
    } catch (error) {
      outcome = { failureCode: error instanceof GitHubScanError ? error.code : 'SOURCE_SCAN_FAILED' };
    }
    if (cancelled.signal.aborted || options.signal?.aborted) return;
    if ('report' in outcome && !publishStage('saving')) return;
    ledger.finishGitHubScan(job, outcome);
  } finally {
    clearInterval(timer);
  }
}
