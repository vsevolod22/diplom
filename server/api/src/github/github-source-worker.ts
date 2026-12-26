import { createHash } from 'node:crypto';
import type { Job, ScanLedger } from '../ledger/ledger.js';
import type { VulnScanOptions } from '../worker/vuln-worker.js';
import { parseGitHubCommitUrl, type GitHubCommitReference } from './github-commit-reference.js';
import { inspectGitHubDependencies } from './github-dependency-checks.js';
import {
  GITHUB_REPORT_BYTES,
  GITHUB_SCAN_SCOPE,
  parseGitHubScanOutcome,
  type GitHubScanOutcome,
  type GitHubScanStage,
  type GitHubSourceReport,
  type GitHubStaticResult,
} from './github-report.js';
import { readGitHubSourceArchive } from './github-source-archive.js';
import { inspectGitHubSourceFilesDetailed } from './github-static-checks.js';
import { fetchGitHubCommitArchive, GitHubScanError } from './github-transport.js';

type SourceScanStage = Exclude<GitHubScanStage, 'saving'>;
type SourceScanOptions = {
  signal: AbortSignal;
  vuln?: Omit<VulnScanOptions, 'timeoutMs' | 'signal'>;
  publicWorkerScratch?: boolean;
  onStage?: (stage: SourceScanStage) => void;
};

function reportExcessBytes(report: GitHubSourceReport): number {
  return Buffer.byteLength(JSON.stringify({ report })) - GITHUB_REPORT_BYTES;
}

function trimDiagnostics(report: GitHubSourceReport): number {
  let excessBytes = reportExcessBytes(report);

  if (excessBytes <= 0) {
    return excessBytes;
  }

  if (report.omissions) {
    delete report.omissions;
    excessBytes = reportExcessBytes(report);
  }

  for (const section of [report.secrets, report.configuration]) {
    if (excessBytes > 0 && section.coverage) {
      delete section.coverage;
      excessBytes = reportExcessBytes(report);
    }
  }

  return excessBytes;
}

export function fitGitHubReport(report: GitHubSourceReport): GitHubSourceReport {
  // Optional diagnostics must never displace a package or finding.
  let excessBytes = trimDiagnostics(report);

  if (excessBytes <= 0) {
    return report;
  }

  // Keep findings ahead of inventory rows when the shared report cap applies.
  // Removing a row frees its JSON bytes and the preceding comma, when present.
  const sections = [
    { check: report.dependencies, rows: report.dependencies.packages },
    { check: report.vulnerabilities, rows: report.vulnerabilities.findings },
    { check: report.secrets, rows: report.secrets.findings },
    { check: report.configuration, rows: report.configuration.findings },
  ];
  for (const { check, rows } of sections) {
    if (excessBytes <= 0) {
      break;
    }

    if (rows.length === 0) {
      continue;
    }

    check.outcome = 'partial';

    if (check === report.secrets) {
      report.secrets.findingsComplete = false;
    } else if (check === report.configuration) {
      report.configuration.findingsComplete = false;
    }

    // Marking the result partial/truncated can add bytes ("true" -> "false",
    // or a new optional field on a legacy report). Recompute before popping rows.
    excessBytes = reportExcessBytes(report);
    while (excessBytes > 0 && rows.length > 0) {
      const row = rows.pop();
      excessBytes -= Buffer.byteLength(JSON.stringify(row)) + (rows.length > 0 ? 1 : 0);
    }
  }

  if (excessBytes > 0) {
    throw new GitHubScanError('SOURCE_SCAN_FAILED');
  }

  return report;
}

function staticReport(
  detailed: ReturnType<typeof inspectGitHubSourceFilesDetailed>['secrets'],
  missedInput: boolean,
  archiveOmitted: number,
): GitHubStaticResult {
  const { result, findingsComplete, coverage } = detailed;
  const outcome = missedInput && result.outcome !== 'failed' ? 'partial' : result.outcome;

  return {
    ...result,
    outcome,
    findings: [...result.findings],
    findingsComplete,
    ...(coverage ? { coverage: { ...coverage, archiveOmitted } } : {}),
  };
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
  const staticChecks = inspectGitHubSourceFilesDetailed(snapshot.files);
  const { dependencies, vulnerabilities } = await inspectGitHubDependencies(snapshot.files, options);
  options.signal.throwIfAborted();
  const { missedChecks, missedCounts } = snapshot;
  const report: GitHubSourceReport = {
    version: 1,
    commitUrl: reference.url,
    archiveSha256,
    checkedAt: new Date().toISOString(),
    trackedFiles: snapshot.trackedFiles,
    inspectedFiles: snapshot.files.length,
    omittedFiles: snapshot.omittedFiles,
    ...(snapshot.omittedFiles ? { omissions: snapshot.omissions } : {}),
    dependencies: {
      ...dependencies,
      outcome:
        missedChecks.dependencies && dependencies.outcome === 'checked' ? 'partial' : dependencies.outcome,
      packages: [...dependencies.packages],
    },
    vulnerabilities: {
      ...vulnerabilities,
      outcome:
        missedChecks.dependencies && vulnerabilities.outcome === 'checked'
          ? 'partial'
          : vulnerabilities.outcome,
      findings: [...vulnerabilities.findings],
    },
    secrets: staticReport(staticChecks.secrets, missedChecks.secrets, missedCounts.secrets),
    configuration: staticReport(
      staticChecks.configuration,
      missedChecks.configuration,
      missedCounts.configuration,
    ),
  };

  return parseGitHubScanOutcome({ report: fitGitHubReport(report) }, reference.url);
}

const GITHUB_WORKER_SLOTS = 3;

/** Run consecutive source jobs together. Image work still has exclusive use of
 * the worker, and the next image retains its place in the shared queue. */
export async function consumeGitHubBatch(
  ledger: ScanLedger,
  first: Job,
  options: { signal?: AbortSignal; vuln?: SourceScanOptions['vuln']; publicWorkerScratch: boolean },
  now: number,
  leaseMs: number,
  runner = scanGitHubCommit,
): Promise<void> {
  const jobs = [first];
  while (jobs.length < GITHUB_WORKER_SLOTS && !options.signal?.aborted) {
    const next = ledger.claim(now, leaseMs, undefined, GITHUB_SCAN_SCOPE);

    if (!next) {
      break;
    }

    jobs.push(next);
  }
  // Do not close the ledger or begin image work while siblings are cleaning up.
  const results = await Promise.allSettled(
    jobs.map((job) => consumeGitHubScan(ledger, job, { ...options, enabled: true }, runner)),
  );
  for (const result of results) {
    if (result.status === 'rejected') {
      throw result.reason;
    }
  }
}

export async function consumeGitHubScan(
  ledger: ScanLedger,
  job: Job,
  options: {
    signal?: AbortSignal;
    vuln?: SourceScanOptions['vuln'];
    enabled: boolean;
    publicWorkerScratch?: boolean;
  },
  runner = scanGitHubCommit,
): Promise<void> {
  if (options.signal?.aborted) {
    return;
  }

  const reference = parseGitHubCommitUrl(`https://github.com/${job.repository}/commit/${job.digest}`);

  // An expired lease can recover once after a worker interruption.
  if (
    !options.enabled ||
    !reference ||
    job.registry !== 'github.com' ||
    job.platform !== 'source' ||
    job.attempts > 2
  ) {
    ledger.finishGitHubScan(job, { failureCode: 'SOURCE_SCAN_FAILED' });

    return;
  }

  const cancelled = new AbortController();
  const signal = AbortSignal.any([
    cancelled.signal,
    AbortSignal.timeout(175_000),
    ...(options.signal ? [options.signal] : []),
  ]);
  const checkLease = () => {
    try {
      if (!ledger.checkpointActive(job)) {
        cancelled.abort();
      }
    } catch {
      cancelled.abort();
    }
  };
  const publishStage = (stage: GitHubScanStage): boolean => {
    try {
      if (ledger.setGitHubScanStage(job, stage)) {
        return true;
      }
    } catch {
      // Leave the claim recoverable on lease expiry if progress storage is unavailable.
    }
    cancelled.abort();

    return false;
  };
  checkLease();

  if (signal.aborted) {
    return;
  }

  const timer = setInterval(checkLease, 250);
  try {
    let outcome: GitHubScanOutcome;
    try {
      outcome = await runner(reference, {
        signal,
        vuln: options.vuln,
        publicWorkerScratch: options.publicWorkerScratch,
        onStage: (stage) => {
          if (!signal.aborted) {
            publishStage(stage);
          }

          signal.throwIfAborted();
        },
      });
      signal.throwIfAborted();
    } catch (error) {
      outcome = { failureCode: error instanceof GitHubScanError ? error.code : 'SOURCE_SCAN_FAILED' };
    }

    if (cancelled.signal.aborted || options.signal?.aborted) {
      return;
    }

    if ('report' in outcome && !publishStage('saving')) {
      return;
    }

    ledger.finishGitHubScan(job, outcome);
  } finally {
    clearInterval(timer);
  }
}
