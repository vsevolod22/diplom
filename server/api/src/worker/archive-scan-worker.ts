import { lstat, mkdir, symlink } from 'node:fs/promises';
import {
  prepareNginxArchive,
  NGINX_ARCHIVE_TARGET,
  type ArchiveTarget,
} from '../oci/bounded-image-archive.js';
import { validateArchiveJson } from '../oci/archive-identity.js';
import { imageFailureDetail, type ImageFailureDetail } from '../oci/image-failure.js';
import { ARCHIVE_LIMITS } from '../oci/layer-tar-validator.js';
import { preparePublicImageArchive } from '../oci/public-image-archive.js';
import {
  PUBLIC_IMAGE_LIMITS,
  PUBLIC_IMAGE_RESOURCE_POLICY,
  isPublicReceipt,
  validPublicTarget,
  type PublicImageTarget,
} from '../oci/public-image-policy.js';
import { ARCHIVE_CHECKS, inCheckOrder, type ArchiveCheck } from '../scans/scan-checks.js';
import { MissingPackageInventory, parseImageSbom } from './cyclonedx-components.js';
import { parseSecretFindings } from './secret-findings.js';
import { assertDbFreshness, type VerifiedDbIdentity } from './vuln-db-bundle.js';
import type { VulnScanOptions } from './vuln-worker.js';
import { CURRENT_DB_POLICY, LEGACY_DB_POLICY, evaluateDbPolicy } from './cve-db-policy.mjs';
import { invokeArchiveScanner, requireArchiveScanner, verifiedDb } from './archive-input.js';
import {
  nginxVulnOutcome,
  publicVulnOutcome,
  type ArchiveOs,
  type ArchiveScanReport,
  type Failure,
} from './archive-outcomes.js';
import { auditArchiveScratch, JAVA_INDEX } from './archive-scratch.js';

export type { ArchiveScanReport };

const failure = (reason: Failure['reason'] = 'SCAN_FAILED'): Failure => ({ outcome: 'failed', reason });

// Internal lifecycle injection exercises runner -> ledger failures without network/Trivy.
// HTTP callers and production options cannot supply these dependencies.
const archiveLifecycle = {
  requireScanner: requireArchiveScanner,
  prepare: prepareNginxArchive,
  invoke: invokeArchiveScanner,
  verifiedDb,
  audit: auditArchiveScratch,
};
// Internal test seam can tighten, never replace or extend, the production deadline.
type DeadlineLifecycle = { deadlineSignal?: AbortSignal };

// Closed qualification runner: there is intentionally no admission/enable flag.
// Both exact candidates remain unqualified; the old candidate retains the EOL negative proof.
export async function scanNginxArchive(
  checks: ArchiveCheck[],
  options: ScanOptions & { target?: ArchiveTarget },
  lifecycle: typeof archiveLifecycle & DeadlineLifecycle = archiveLifecycle,
): Promise<ArchiveScanReport> {
  return scanArchiveChecks(
    checks,
    options,
    { ...lifecycle, prepare: (signal) => lifecycle.prepare(signal, options.target ?? NGINX_ARCHIVE_TARGET) },
    false,
  );
}

const publicArchiveLifecycle = { ...archiveLifecycle, prepare: preparePublicImageArchive };
export async function scanPublicImageArchive(
  checks: ArchiveCheck[],
  options: ScanOptions & { target: PublicImageTarget },
  lifecycle: typeof publicArchiveLifecycle & DeadlineLifecycle = publicArchiveLifecycle,
): Promise<ArchiveScanReport> {
  if (!validPublicTarget(options.target)) {
    throw new TypeError('Invalid public archive target');
  }

  const target = Object.freeze({ ...options.target });

  return scanArchiveChecks(
    checks,
    options,
    {
      ...lifecycle,
      prepare: async (signal) => {
        const archive = await lifecycle.prepare(signal, target);

        if (
          !isPublicReceipt(archive.receipt) ||
          ['registry', 'repository', 'digest', 'platform', 'configDigest'].some(
            (key) =>
              target[key as keyof PublicImageTarget] !== undefined &&
              archive.receipt[key as keyof PublicImageTarget] !== target[key as keyof PublicImageTarget],
          )
        ) {
          await archive.cleanup();
          throw new TypeError('Unbound public archive');
        }

        return archive;
      },
    },
    true,
  );
}

type Lifecycle = Omit<typeof archiveLifecycle, 'prepare'> &
  DeadlineLifecycle & {
    prepare: (signal?: AbortSignal) => ReturnType<typeof prepareNginxArchive>;
  };
type ScanOptions = {
  signal?: AbortSignal;
  vuln?: VulnScanOptions;
  onCheckpoint?: (check: ArchiveCheck, report: ArchiveScanReport) => boolean;
};
type PreparedArchive = Awaited<ReturnType<Lifecycle['prepare']>>;

function validateChecks(checks: ArchiveCheck[]): void {
  if (!checks.length || checks.length > ARCHIVE_CHECKS.length || !inCheckOrder(checks, ARCHIVE_CHECKS)) {
    throw new Error('Invalid archive checks');
  }
}

function scanFailures(detailed: boolean, deadline: AbortSignal, controller: AbortController) {
  let scratchInvalid = false;
  let scratchDetail: ImageFailureDetail | undefined;
  function invalidateScratch() {
    scratchInvalid = true;
    controller.abort();
  }

  function auditFailure(error: unknown) {
    scratchDetail = imageFailureDetail(error);
    invalidateScratch();
  }

  const withDetail = (value: Failure, detail?: ImageFailureDetail): Failure =>
    detailed && detail ? { ...value, failureDetail: detail } : value;
  const abortedFailure = () =>
    withDetail(
      failure(scratchInvalid ? 'SCAN_FAILED' : 'SCAN_TIMEOUT'),
      scratchInvalid
        ? scratchDetail
        : deadline.aborted
          ? { reason: 'DEADLINE_EXCEEDED', stage: 'scan' }
          : undefined,
    );
  function scanFailure(error: unknown, signal: AbortSignal): Failure {
    const detail = imageFailureDetail(error);

    return signal.aborted
      ? abortedFailure()
      : withDetail(
          failure(detailed && detail?.reason === 'DEADLINE_EXCEEDED' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED'),
          detail,
        );
  }

  return { invalidateScratch, auditFailure, abortedFailure, scanFailure };
}

function monitorScratch(
  audit: () => Promise<number>,
  auditFailure: (error: unknown) => void,
  initialBytes: number,
) {
  let monitoring = false;
  let peak = initialBytes;
  function record(bytes: number) {
    peak = Math.max(peak, bytes);
  }

  const monitor = setInterval(() => {
    if (monitoring) {
      return;
    }

    monitoring = true;
    void (async () => {
      record(await audit());
    })()
      .catch(auditFailure)
      .finally(() => {
        monitoring = false;
      });
  }, 100);

  return {
    monitor,
    record,
    get peak() {
      return peak;
    },
    get monitoring() {
      return monitoring;
    },
  };
}

function applyDbPolicy(report: ArchiveScanReport, options: ScanOptions, stage: 'checkpoint' | 'final') {
  if (!report.vuln || report.vuln.outcome === 'failed' || !report.vuln.db) {
    return;
  }

  try {
    const policy = options.vuln?.policy ?? LEGACY_DB_POLICY;
    assertDbFreshness(report.vuln.db, report.checkedAt, policy);

    if (policy === CURRENT_DB_POLICY) {
      if (stage === 'checkpoint') {
        // The provisional policy belongs only to this checkpoint.
        report.vuln = {
          ...report.vuln,
          dbPolicy: evaluateDbPolicy(report.vuln.db, policy, report.checkedAt),
        };
      } else {
        report.vuln.dbPolicy = evaluateDbPolicy(report.vuln.db, policy, report.checkedAt);
      }
    }
  } catch {
    report.vuln = failure('DB_UNAVAILABLE');
  }
}

function archivePublication(
  archive: PreparedArchive,
  scratch: ReturnType<typeof monitorScratch>,
  options: ScanOptions,
  controller: AbortController,
  signal: AbortSignal,
) {
  let checkpointAccepted = false;
  const report: ArchiveScanReport = {
    receipt: archive.receipt,
    scannerVersion: '0.69.3',
    checkedAt: 0,
    metrics: { ...archive.metrics, scratchPeak: scratch.peak },
  };

  function checkpoint(check: ArchiveCheck) {
    const completed: ArchiveScanReport = {
      receipt: report.receipt,
      scannerVersion: report.scannerVersion,
      checkedAt: Date.now(),
      metrics: { ...archive.metrics, scratchPeak: scratch.peak },
      [check]: report[check],
    };
    applyDbPolicy(completed, options, 'checkpoint');

    return completed;
  }

  function recordAcceptance(accepted: boolean) {
    if (accepted) {
      checkpointAccepted = true;
    } else {
      controller.abort();
    }
  }

  function finish(checks: ArchiveCheck[], abortedFailure: () => Failure) {
    // Accepted audited evidence belongs to the fenced checkpoint, not this mutable
    // report. A later audit/deadline failure must retain recovery authority instead
    // of delivering replacement failures (or any later unaudited checked output).
    if (signal.aborted && checkpointAccepted) {
      throw new Error('Archive interrupted after accepted checkpoint');
    }

    if (signal.aborted) {
      for (const check of checks) {
        report[check] = abortedFailure();
      }
    }

    // Capture true completion once; ledger replaces only the provisional evaluation at its own fence.
    report.checkedAt = Date.now();
    report.metrics.scratchPeak = scratch.peak;
    applyDbPolicy(report, options, 'final');

    return report;
  }

  return { report, checkpoint, recordAcceptance, finish };
}

async function scanArchiveChecks(
  checks: ArchiveCheck[],
  options: ScanOptions,
  lifecycle: Lifecycle,
  publicImage: boolean,
): Promise<ArchiveScanReport> {
  const limits = publicImage ? PUBLIC_IMAGE_LIMITS : ARCHIVE_LIMITS;
  validateChecks(checks);
  lifecycle.requireScanner();
  const controller = new AbortController();
  const deadline = AbortSignal.any([
    AbortSignal.timeout(600_000),
    ...(lifecycle.deadlineSignal ? [lifecycle.deadlineSignal] : []),
  ]);
  const signal = AbortSignal.any([controller.signal, deadline, ...(options.signal ? [options.signal] : [])]);
  const archive = await lifecycle.prepare(signal);
  const targetImage = `${archive.receipt.registry}/${archive.receipt.repository}@${archive.receipt.digest}`;
  const binding = { receipt: archive.receipt, archivePath: archive.archivePath };
  const initialBytes = archive.metrics.archiveBytes;
  const detailed = publicImage && archive.receipt.resourcePolicyVersion === PUBLIC_IMAGE_RESOURCE_POLICY;
  const { invalidateScratch, auditFailure, abortedFailure, scanFailure } = scanFailures(
    detailed,
    deadline,
    controller,
  );
  let javaIndex: typeof JAVA_INDEX | undefined;
  const audit = () =>
    lifecycle.audit(
      archive.directory,
      options.vuln ? `${options.vuln.cacheDir}/db` : undefined,
      undefined,
      limits,
      javaIndex,
    );
  const scratch = monitorScratch(audit, auditFailure, initialBytes);
  const { report, checkpoint, recordAcceptance, finish } = archivePublication(
    archive,
    scratch,
    options,
    controller,
    signal,
  );
  try {
    await mkdir(`${archive.directory}/cache`, { mode: 0o700 });

    if (options.vuln) {
      await symlink(`${options.vuln.cacheDir}/db`, `${archive.directory}/cache/db`);
    }

    // Trivy also needs its Java index for CycloneDX, even on SBOM-only jobs.
    if (publicImage && checks.some((check) => check !== 'secret')) {
      const mount = await lstat(JAVA_INDEX).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      });

      if (mount) {
        if (!mount.isDirectory() || mount.uid !== 0 || mount.mode & 0o022) {
          throw new Error('Invalid Java index mount');
        }

        for (const file of ['metadata.json', 'trivy-java.db']) {
          const info = await lstat(`${JAVA_INDEX}/${file}`);

          if (!info.isFile() || info.uid !== 0 || info.mode & 0o022 || !info.size) {
            throw new Error('Invalid Java index file');
          }
        }
        javaIndex = JAVA_INDEX;
        await symlink(javaIndex, `${archive.directory}/cache/java-db`);
      }
    }

    for (const check of checks) {
      if (signal.aborted) {
        report[check] = abortedFailure();
        continue;
      }

      try {
        let db: Readonly<VerifiedDbIdentity> | undefined;

        if (check === 'vuln') {
          try {
            if (!options.vuln) {
              throw new Error();
            }

            db = await lifecycle.verifiedDb(options.vuln);
          } catch {
            report.vuln = failure('DB_UNAVAILABLE');
            continue;
          }
        }

        const value = await lifecycle.invoke(check, binding, archive.directory, signal);

        if (check === 'sbom') {
          report.sbom = {
            outcome: 'checked',
            sbom: parseImageSbom(value, targetImage, 'linux/amd64', binding),
          };
          continue;
        }

        const raw = validateArchiveJson(value, binding);

        if (check === 'secret') {
          report.secret = {
            outcome: 'checked',
            findings: parseSecretFindings(raw, publicImage ? binding : undefined),
          };
          continue;
        }

        const metadata = raw.Metadata as { OS?: ArchiveOs };
        let after: Readonly<VerifiedDbIdentity>;
        try {
          after = await lifecycle.verifiedDb(options.vuln!);

          if (JSON.stringify(after) !== JSON.stringify(db)) {
            throw new Error('DB changed');
          }
        } catch {
          report.vuln = signal.aborted ? abortedFailure() : failure('DB_UNAVAILABLE');
          continue;
        }
        const os = metadata.OS;
        report.vuln = publicImage
          ? publicVulnOutcome(os, raw, targetImage, binding, after)
          : nginxVulnOutcome(os, raw, targetImage, binding, db, after);
      } catch (error) {
        if (publicImage && check === 'sbom' && !signal.aborted && error instanceof MissingPackageInventory) {
          report.sbom = { outcome: 'unsupported', reason: 'SBOM_INVENTORY_UNKNOWN' };
          continue;
        }

        report[check] = scanFailure(error, signal);
      } finally {
        if (options.onCheckpoint && !signal.aborted) {
          // A completed subprocess and parser are not enough: close the scratch audit
          // for this check before granting durable publication authority.
          while (scratch.monitoring) {
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
          try {
            const bytes = await audit();
            scratch.record(bytes);

            if (bytes > limits.scratchBytes) {
              invalidateScratch();
            }
          } catch (error) {
            auditFailure(error);
          }

          if (!signal.aborted) {
            const completed = checkpoint(check);
            // Synchronous callback: its SQLite transaction competes directly with cancel.
            // Exceptions are not scanner failures and must not be swallowed/relabelled.
            recordAcceptance(options.onCheckpoint(check, completed));
          }
        }
      }
    }
    clearInterval(scratch.monitor);
    while (scratch.monitoring) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    try {
      const finalBytes = await audit();
      scratch.record(finalBytes);

      if (finalBytes > limits.scratchBytes) {
        throw new Error('Invalid archive scratch');
      }
    } catch (error) {
      auditFailure(error);
    }

    return finish(checks, abortedFailure);
  } finally {
    clearInterval(scratch.monitor);
    while (scratch.monitoring) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await archive.cleanup();
  }
}
