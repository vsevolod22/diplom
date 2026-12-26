import type { Job, ScanLedger } from '../ledger/ledger.js';
import { NGINX_ARCHIVE_CANDIDATES } from '../oci/bounded-image-archive.js';
import { exactLocalTarget, localChecksAllowed, validLocalBinding } from '../oci/nginx-local-policy.js';
import { validPublicTarget } from '../oci/public-image-policy.js';
import { canonicalChecks, type ArchiveCheck, type ScanCheck } from '../scans/scan-checks.js';
import { assertArchiveDbFreshness } from './archive-result-contract.js';
import type { ArchiveScanReport, scanNginxArchive, scanPublicImageArchive } from './archive-scan-worker.js';
import { LEGACY_DB_POLICY, DbPolicyContractError, DbUsabilityError } from './cve-db-policy.mjs';
import type { runImageConfig } from './image-config-runner.js';
import type { VulnScanOptions } from './vuln-worker.js';

export type ArchivePolicy = {
  archivePolicy?: 'local' | 'proof';
  publicImagePolicy?: boolean;
  vuln?: Omit<VulnScanOptions, 'timeoutMs' | 'signal'>;
};
export type ArchiveRunners = {
  archiveRunner: typeof scanNginxArchive;
  publicArchiveRunner: typeof scanPublicImageArchive;
};
export type ImageConfig = Awaited<ReturnType<typeof runImageConfig>>;
type ArchiveOptions = Omit<Parameters<typeof scanNginxArchive>[1], 'target'>;

function exactNginxCandidate(job: Job) {
  return NGINX_ARCHIVE_CANDIDATES.find(
    (target) =>
      target.registry === job.registry &&
      target.repository === job.repository &&
      target.digest === job.digest &&
      target.platform === job.platform,
  );
}

function allowsNginxArchive(job: Job, options: ArchivePolicy, canonical: ScanCheck[] | null): boolean {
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

export function imagePlan(job: Job, options: ArchivePolicy) {
  const canonical = canonicalChecks(job.checks);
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
  const requested = (canonical ?? ['secret']).filter((check): check is ArchiveCheck => check !== 'config');

  return job.scope === 'image' ? { canonical, requested, publicArchive } : null;
}

export function selectArchiveRunner(
  job: Job,
  publicArchive: boolean,
  requested: ArchiveCheck[],
  runners: ArchiveRunners,
) {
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

export function archiveOptions(
  job: Job,
  options: ArchivePolicy,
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

export function archiveCheckpoints(ledger: ScanLedger, job: Job, controller: AbortController) {
  let checkpointFailure: { error: unknown } | undefined;
  let checkpointCommitted = false;

  function onCheckpoint(check: ArchiveCheck, completed: ArchiveScanReport) {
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

function markUnavailable(report: ArchiveScanReport, error: unknown) {
  if (!(error instanceof DbUsabilityError)) {
    throw error;
  }

  report.vuln = { outcome: 'failed', reason: 'DB_UNAVAILABLE' };
}

// Persistence is outside the scanner fallback. Only a genuine DB freshness
// crossing is converted to the existing CVE outcome; SQLite errors propagate.
export function persistArchive(
  ledger: ScanLedger,
  job: Job,
  report: ArchiveScanReport,
  config: ImageConfig,
): void {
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
