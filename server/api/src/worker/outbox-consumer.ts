import { setTimeout as delay } from 'node:timers/promises';
import {
  parallelArchiveCandidate,
  type CombinedOutcome,
  type Job,
  type ScanLedger,
} from '../ledger/ledger.js';
import { scanPinned, type ScanResult } from './scan-worker.js';
import { scanSbomPinned, type SbomScanResult } from './sbom-worker.js';
import { scanVulnPinned, type VulnScanOptions, type VulnScanResult } from './vuln-worker.js';
import { scannerFailure } from './scanner-errors.js';
import { assertArchiveDbFreshness } from './archive-result-contract.js';
import {
  LEGACY_DB_POLICY,
  CURRENT_DB_POLICY,
  DbPolicyContractError,
  DbUsabilityError,
} from './cve-db-policy.mjs';
import { scanNginxArchive, scanPublicImageArchive, type ArchiveScanReport } from './archive-scan-worker.js';
import { validPublicTarget } from '../oci/public-image-policy.js';
import { MAX_PUBLIC_ARCHIVES } from '../oci/archive-capacity.js';
import { NGINX_ARCHIVE_CANDIDATES } from '../oci/bounded-image-archive.js';
import { runImageConfig } from './image-config-runner.js';
import type { ConfigLoader } from '../oci/pinned-image-config.js';
import { exactLocalTarget, localChecksAllowed, validLocalBinding } from '../oci/nginx-local-policy.js';
import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import { consumeGitHubBatch, consumeGitHubScan } from '../github/github-source-worker.js';

type Options = {
  timeoutMs: number;
  dbDir: string;
  signal?: AbortSignal;
  configLoader?: ConfigLoader;
  archivePolicy?: 'local' | 'proof';
  publicImagePolicy?: boolean;
  imageConcurrency?: number;
  vuln?: Omit<VulnScanOptions, 'timeoutMs' | 'signal'>;
};
type ScannerCheck = CombinedOutcome['check'];
type Check = ScannerCheck | 'config';
const order: Check[] = ['secret', 'sbom', 'vuln', 'config'];

type Runners = {
  runner: NonNullable<Parameters<typeof consumeOne>[2]>;
  sbomRunner: NonNullable<Parameters<typeof consumeOne>[4]>;
  vulnRunner: NonNullable<Parameters<typeof consumeOne>[5]>;
  archiveRunner: typeof scanNginxArchive;
  publicArchiveRunner: typeof scanPublicImageArchive;
};
type ImageConfig = Awaited<ReturnType<typeof runImageConfig>>;
const ARCHIVE_LEASE_MS = 627_000;

function checks(value: string): Check[] | null {
  try {
    const parsed: unknown = JSON.parse(value);

    if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > order.length) {
      return null;
    }

    const result: Check[] = [];
    let previous = -1;
    for (const check of parsed) {
      const position = order.indexOf(check);

      if (position <= previous) {
        return null;
      }

      result.push(order[position]);
      previous = position;
    }

    return JSON.stringify(parsed) === value ? result : null;
  } catch {
    return null;
  }
}

function canFillArchiveSlots(first: Job, options: Options, concurrency: number) {
  return (
    options.publicImagePolicy &&
    !options.archivePolicy &&
    !first.executionProfile &&
    Number.isInteger(concurrency) &&
    concurrency > 1 &&
    concurrency <= MAX_PUBLIC_ARCHIVES &&
    parallelArchiveCandidate(first)
  );
}

function trackArchiveTasks(run: (job: Job) => Promise<boolean>) {
  const failures: unknown[] = [];
  const active = new Set<Promise<void>>();
  const start = (job: Job) => {
    const task = run(job)
      .then(
        () => undefined,
        (error: unknown) => {
          failures.push(error);
        },
      )
      .finally(() => {
        active.delete(task);
      });
    active.add(task);
  };

  return { start, active, failures };
}

// Called only by a separately isolated worker process. An expired lease may start
// another attempt; every persistence operation is fenced by the ledger.
export async function consumeOne(
  ledger: ScanLedger,
  options: Options,
  runner: (
    job: Job,
    options: { timeoutMs: number; dbDir: string; signal?: AbortSignal },
  ) => Promise<ScanResult> = scanPinned,
  now = Date.now(),
  sbomRunner: (
    job: Job,
    options: { timeoutMs: number; cacheDir: string; signal?: AbortSignal },
  ) => Promise<SbomScanResult> = scanSbomPinned,
  vulnRunner: (job: Job, options: VulnScanOptions) => Promise<VulnScanResult> = scanVulnPinned,
  archiveRunner: typeof scanNginxArchive = scanNginxArchive,
  publicArchiveRunner: typeof scanPublicImageArchive = scanPublicImageArchive,
): Promise<boolean> {
  // Reserve the legacy sequential budget. claim adds the bounded config budget
  // only when config is selected, preserving existing lease timing for old jobs.
  if (options.signal?.aborted) {
    return false;
  }

  const leaseMs = 3 * options.timeoutMs + 27_000;
  const concurrency = options.imageConcurrency ?? 1;
  const first = ledger.claim(now, leaseMs, ARCHIVE_LEASE_MS, undefined, options.publicImagePolicy);

  if (!first) {
    return false;
  }

  const runners = { runner, sbomRunner, vulnRunner, archiveRunner, publicArchiveRunner };
  const run = (job: Job) => consumeClaimed(ledger, job, options, now, leaseMs, runners);

  if (!canFillArchiveSlots(first, options, concurrency)) {
    return run(first);
  }

  // Keep slots available throughout the scan. Stop claiming on shutdown or
  // failure and drain every outstanding lease before closing the ledger.
  const { start, active, failures } = trackArchiveTasks(run);
  start(first);
  try {
    while (active.size && !failures.length && !options.signal?.aborted) {
      if (active.size === concurrency) {
        await Promise.race(active);
        continue;
      }

      const next = ledger.claim(Date.now(), leaseMs, ARCHIVE_LEASE_MS, 'public-archive', true);

      if (next) {
        start(next);
      } else {
        await delay(300);
      }
    }
  } finally {
    await Promise.all(active);
  }

  if (failures.length) {
    throw failures[0];
  }

  return true;
}

function exactNginxCandidate(job: Job) {
  return NGINX_ARCHIVE_CANDIDATES.find(
    (target) =>
      target.registry === job.registry &&
      target.repository === job.repository &&
      target.digest === job.digest &&
      target.platform === job.platform,
  );
}

function allowsNginxArchive(job: Job, options: Options, canonical: Check[] | null): boolean {
  if (options.archivePolicy === 'local') {
    return (
      exactLocalTarget(job) &&
      validLocalBinding(job.executionProfile) &&
      !!canonical &&
      localChecksAllowed(canonical)
    );
  }

  return (
    options.archivePolicy === 'proof' && !job.executionProfile && !!canonical && !!exactNginxCandidate(job)
  );
}

function imagePlan(job: Job, options: Options) {
  const canonical = checks(job.checks);
  // Only this process's explicit composition can opt generic jobs into archives.
  // The legacy Alpine CVE runner cannot publish unsupported OS coverage.
  // Keep the entire check set on one receipt when CVEs are requested.
  const needsArchive = job.repository !== 'library/alpine' || canonical?.includes('vuln');
  const publicArchive =
    options.publicImagePolicy === true &&
    !job.executionProfile &&
    needsArchive &&
    validPublicTarget(job) &&
    !!canonical &&
    !(job.repository === 'library/nginx' && options.archivePolicy);

  // Composition policy precedes config loading, archive acquisition and every scanner.
  if (
    (!publicArchive &&
      (job.executionProfile || job.repository === 'library/nginx') &&
      !allowsNginxArchive(job, options, canonical)) ||
    (options.publicImagePolicy === true && needsArchive && !publicArchive && !options.archivePolicy)
  ) {
    return null;
  }

  // Preserve legacy single-runner injection for unsupported check sets, but
  // never attribute its output to verified coverage.
  const requested = (canonical ?? ['secret']).filter((check): check is ScannerCheck => check !== 'config');

  return job.scope === 'image' ? { canonical, requested, publicArchive } : null;
}

function failJob(ledger: ScanLedger, job: Job) {
  ledger.finish(job.scanId, job.attempts, 'failed', undefined, job.leaseToken);

  return true;
}

function monitorLease(ledger: ScanLedger, job: Job, options: Options) {
  const controller = new AbortController();
  const callerAbort = () => controller.abort();
  options.signal?.addEventListener('abort', callerAbort, { once: true });

  if (options.signal?.aborted) {
    controller.abort();
  }

  const poll = () => {
    try {
      if (!ledger.checkpointActive(job)) {
        controller.abort();
      }
    } catch {
      controller.abort();
    }
  };
  poll();

  if (controller.signal.aborted) {
    options.signal?.removeEventListener('abort', callerAbort);

    return null;
  }

  const interval = setInterval(poll, 100);
  let onAbort!: () => void;
  const aborted = new Promise<null>((resolve) => {
    onAbort = () => resolve(null);
    controller.signal.addEventListener('abort', onAbort, { once: true });
  });

  function dispose() {
    clearInterval(interval);
    controller.signal.removeEventListener('abort', onAbort);
    options.signal?.removeEventListener('abort', callerAbort);
  }

  return { controller, poll, aborted, dispose };
}

type LeaseMonitor = NonNullable<ReturnType<typeof monitorLease>>;

function markUnavailable(report: ArchiveScanReport, error: unknown) {
  if (!(error instanceof DbUsabilityError)) {
    throw error;
  }

  report.vuln = { outcome: 'failed', reason: 'DB_UNAVAILABLE' };
}

// Persistence is outside the scanner fallback. Only a genuine DB freshness
// crossing is converted to the existing CVE outcome; SQLite errors propagate.
function persistArchive(ledger: ScanLedger, job: Job, report: ArchiveScanReport, config: ImageConfig): void {
  try {
    assertArchiveDbFreshness(report, Date.now(), job.cvePolicy ?? LEGACY_DB_POLICY);
  } catch (error) {
    markUnavailable(report, error);
  }

  const finish = () => ledger.finishArchive(job.scanId, job.attempts, report, config, job.leaseToken);
  try {
    finish();
  } catch (error) {
    markUnavailable(report, error);
    finish();
  }
}

function archiveCheckpoints(ledger: ScanLedger, job: Job, controller: AbortController) {
  let checkpointFailure: { error: unknown } | undefined;
  let checkpointCommitted = false;

  function onCheckpoint(check: ScannerCheck, completed: ArchiveScanReport) {
    if (controller.signal.aborted) {
      return false;
    }

    try {
      const accepted = ledger.checkpointArchive(job, check, completed);

      if (!accepted) {
        controller.abort();
      } else {
        checkpointCommitted = true;
      }

      return accepted;
    } catch (error) {
      // Keep the original storage/contract error even when abort wins the race,
      // cleanup throws, or an injected runner swallows callback exceptions.
      checkpointFailure = { error };
      controller.abort();
      throw error;
    }
  }

  function assertStored() {
    if (checkpointFailure) {
      throw checkpointFailure.error;
    }
  }

  function assertRecoverable(error: unknown) {
    assertStored();

    // A runner/cleanup failure after a commit cannot invent failures for completed
    // siblings or make their checkpoints inaccessible to cancellation/recovery.
    if (checkpointCommitted || error instanceof DbPolicyContractError || error instanceof TypeError) {
      throw error;
    }
  }

  return { onCheckpoint, assertStored, assertRecoverable };
}

type ArchiveOptions = Omit<Parameters<typeof scanNginxArchive>[1], 'target'>;

function selectArchiveRunner(job: Job, publicArchive: boolean, requested: ScannerCheck[], runners: Runners) {
  const { archiveRunner, publicArchiveRunner } = runners;

  if (publicArchive) {
    const target = {
      registry: job.registry,
      repository: job.repository,
      digest: job.digest,
      platform: job.platform,
    };

    return (options: ArchiveOptions) => publicArchiveRunner(requested, { ...options, target });
  }

  const target = exactNginxCandidate(job);

  if (!target) {
    return null;
  }

  return (options: ArchiveOptions) => archiveRunner(requested, { ...options, target });
}

function archiveOptions(
  job: Job,
  options: Options,
  signal: AbortSignal,
  onCheckpoint: ArchiveOptions['onCheckpoint'],
): ArchiveOptions {
  return {
    signal,
    onCheckpoint,
    vuln: options.vuln
      ? {
          ...options.vuln,
          policy: job.cvePolicy ?? LEGACY_DB_POLICY,
          timeoutMs: 120_000,
          signal,
        }
      : undefined,
  };
}

type ImageCompletion =
  | { kind: 'archive'; report: ArchiveScanReport }
  | { kind: 'combined'; outcomes: CombinedOutcome[] }
  | { kind: 'failed'; requested: ScannerCheck[] };

// Check the original lease once more immediately before publishing. A malformed
// legacy check set still polls here but can only fail after monitor disposal.
function finalizeImage(
  ledger: ScanLedger,
  job: Job,
  monitor: LeaseMonitor,
  config: ImageConfig,
  result: ImageCompletion | null,
) {
  monitor.poll();

  if (monitor.controller.signal.aborted || !result) {
    return;
  }

  if (result.kind === 'archive') {
    persistArchive(ledger, job, result.report, config);

    return;
  }

  ledger.finishCombined(
    job.scanId,
    job.attempts,
    result.kind === 'combined'
      ? result.outcomes
      : result.requested.map(
          (check): CombinedOutcome => ({ check, outcome: 'failed', errorCode: 'SCAN_FAILED' }),
        ),
    config,
    job.leaseToken,
  );
}

// A runner that ignores abort cannot hold this consumer indefinitely. Only
// scanner failures are converted; result processing and storage stay outside.
function raceScanner<T>(
  aborted: Promise<null>,
  run: () => T | Promise<T>,
  failure: () => T,
): Promise<T | null> {
  return Promise.race([Promise.resolve().then(run).catch(failure), aborted]);
}

type VulnResult = VulnScanResult | { ok: false; errorCode: 'SCAN_UNAVAILABLE' };

function pinnedScanners(options: Options, runners: Runners, monitor: LeaseMonitor) {
  const { runner, sbomRunner, vulnRunner } = runners;
  const { controller, aborted } = monitor;

  return {
    secret(pinnedJob: Job) {
      return raceScanner<ScanResult>(
        aborted,
        () =>
          runner(pinnedJob, {
            timeoutMs: options.timeoutMs,
            dbDir: options.dbDir,
            signal: controller.signal,
          }),
        () => ({ ok: false, failure: scannerFailure(null) }),
      );
    },
    sbom(pinnedJob: Job) {
      return raceScanner<SbomScanResult>(
        aborted,
        () =>
          sbomRunner(pinnedJob, {
            timeoutMs: options.timeoutMs,
            cacheDir: options.dbDir,
            signal: controller.signal,
          }),
        () => ({ ok: false, errorCode: 'SCAN_FAILED' }),
      );
    },
    vuln(pinnedJob: Job) {
      return raceScanner<VulnResult>(
        aborted,
        () =>
          options.vuln
            ? vulnRunner(pinnedJob, {
                ...options.vuln,
                timeoutMs: options.timeoutMs,
                signal: controller.signal,
              })
            : { ok: false, errorCode: 'SCAN_UNAVAILABLE' },
        () => ({ ok: false, errorCode: 'SCAN_FAILED' }),
      );
    },
  };
}

type PinnedResult =
  | { check: 'secret'; result: ScanResult | null }
  | { check: 'sbom'; result: SbomScanResult | null }
  | { check: 'vuln'; result: VulnResult | null };

function pinnedOutcome(
  { check, result }: PinnedResult,
  signal: AbortSignal,
  job: Job,
  image: string,
): CombinedOutcome | null {
  if (result === null || signal.aborted) {
    return null;
  }

  if (check === 'secret') {
    return result.ok
      ? { check, outcome: 'checked', findings: result.findings, scannerVersion: result.scannerVersion }
      : { check, outcome: 'failed', errorCode: result.failure.errorCode };
  }

  if (check === 'sbom') {
    return result.ok
      ? { check, outcome: 'checked', sbom: result.sbom, scannerVersion: result.scannerVersion }
      : { check, outcome: 'failed', errorCode: result.errorCode };
  }

  return result.ok
    ? {
        check,
        outcome: 'checked',
        image,
        findings: result.findings,
        scannerVersion: result.scannerVersion,
        ...(job.cvePolicy === CURRENT_DB_POLICY ? { dbEvidence: result.dbEvidence } : {}),
      }
    : { check, outcome: 'failed', errorCode: result.errorCode };
}

function dispatchGitHub(ledger: ScanLedger, job: Job, options: Options, now: number, leaseMs: number) {
  if (options.publicImagePolicy && options.dbDir === '/tmp/trivy') {
    return consumeGitHubBatch(
      ledger,
      job,
      {
        signal: options.signal,
        vuln: options.vuln,
        publicWorkerScratch: true,
      },
      now,
      leaseMs,
    );
  }

  return consumeGitHubScan(ledger, job, {
    enabled: options.publicImagePolicy === true,
    signal: options.signal,
    vuln: options.vuln,
  });
}

async function consumeClaimed(
  ledger: ScanLedger,
  job: Job,
  options: Options,
  now: number,
  leaseMs: number,
  runners: Runners,
): Promise<boolean> {
  if (job.scope === GITHUB_SCAN_SCOPE) {
    await dispatchGitHub(ledger, job, options, now, leaseMs);

    return true;
  }

  const plan = imagePlan(job, options);

  if (!plan) {
    return failJob(ledger, job);
  }

  const monitor = monitorLease(ledger, job, options);

  if (!monitor) {
    return true;
  }

  const { canonical, requested, publicArchive } = plan;
  const { controller, poll, aborted } = monitor;
  const outcomes: CombinedOutcome[] = [];
  const image = `${job.registry}/${job.repository}@${job.digest}`;
  try {
    const config = await runImageConfig(
      ledger,
      job,
      controller.signal,
      options.configLoader,
      options.publicImagePolicy === true,
    );
    poll();

    if (controller.signal.aborted) {
      return true;
    }

    if (canonical?.includes('config') && !ledger.checkpointConfig(job, config)) {
      return true;
    }

    if ((publicArchive || job.repository === 'library/nginx') && requested.length) {
      const runArchive = selectArchiveRunner(job, !!publicArchive, requested, runners);

      if (!canonical || !runArchive) {
        return failJob(ledger, job);
      }

      const checkpoints = archiveCheckpoints(ledger, job, controller);
      let report: ArchiveScanReport | null;
      try {
        report = await Promise.race([
          runArchive(archiveOptions(job, options, controller.signal, checkpoints.onCheckpoint)),
          aborted,
        ]);
      } catch (error) {
        checkpoints.assertRecoverable(error);
        finalizeImage(ledger, job, monitor, config, { kind: 'failed', requested });

        return true;
      }

      checkpoints.assertStored();

      if (report !== null) {
        finalizeImage(ledger, job, monitor, config, { kind: 'archive', report });
      }

      return true;
    }

    const scanners = pinnedScanners(options, runners, monitor);
    for (const check of requested) {
      poll();

      if (controller.signal.aborted) {
        return true;
      }

      const pinnedJob = { ...job, checks: JSON.stringify([check]) };

      const completed: PinnedResult =
        check === 'secret'
          ? { check, result: await scanners.secret(pinnedJob) }
          : check === 'sbom'
            ? { check, result: await scanners.sbom(pinnedJob) }
            : { check, result: await scanners.vuln(pinnedJob) };
      const outcome = pinnedOutcome(completed, controller.signal, job, image);

      if (!outcome) {
        return true;
      }

      outcomes.push(outcome);

      if (canonical && !ledger.checkpointCombined(job, outcome)) {
        return true;
      }
    }
    finalizeImage(ledger, job, monitor, config, canonical ? { kind: 'combined', outcomes } : null);
  } finally {
    monitor.dispose();
  }
  poll();

  if (!controller.signal.aborted && !canonical) {
    return failJob(ledger, job);
  }

  return true;
}
