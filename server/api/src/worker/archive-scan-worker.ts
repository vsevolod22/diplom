import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, stat, symlink } from 'node:fs/promises';
import {
  prepareNginxArchive,
  NGINX_ARCHIVE_TARGET,
  type ArchiveTarget,
  type ArchiveReceipt,
} from '../oci/bounded-image-archive.js';
import { validateArchiveJson, type ArchiveBinding } from '../oci/archive-identity.js';
import { ARCHIVE_LIMITS } from '../oci/layer-tar-validator.js';
import { preparePublicImageArchive } from '../oci/public-image-archive.js';
import {
  PUBLIC_IMAGE_LIMITS,
  PUBLIC_IMAGE_RESOURCE_POLICY,
  publicReceiptLimits,
  isPublicReceipt,
  validPublicTarget,
  type PublicImageTarget,
} from '../oci/public-image-policy.js';
import { publicOs } from './public-image-evidence.js';
import { MissingPackageInventory, parseImageSbom, type ImageSbom } from './cyclonedx-components.js';
import { parseSecretFindings, type SecretFinding } from './secret-findings.js';
import { parseVulnFindings, type VulnFinding } from './vuln-findings.js';
import { assertDbFreshness, preflightVulnDbBundle, type VerifiedDbIdentity } from './vuln-db-bundle.js';
import type { VulnScanOptions } from './vuln-worker.js';
import {
  CURRENT_DB_POLICY,
  LEGACY_DB_POLICY,
  evaluateDbPolicy,
  type DbPolicyReceipt,
} from './cve-db-policy.mjs';
import { runArchiveProcess } from './archive-process.js';
import { auditArchiveScratch, JAVA_INDEX } from './archive-scratch.js';

import { imageFailureDetail, type ImageFailureDetail } from '../oci/image-failure.js';

type Failure = {
  outcome: 'failed';
  reason: 'SCAN_FAILED' | 'SCAN_TIMEOUT' | 'DB_UNAVAILABLE';
  failureDetail?: ImageFailureDetail;
};
type Unsupported = {
  outcome: 'unsupported';
  reason: 'OS_EOL' | 'OS_UNKNOWN' | 'NODE_INVENTORY_ABSENT' | 'NODE_INVENTORY_UNKNOWN';
};
export type ArchiveScanReport = {
  receipt: ArchiveReceipt;
  scannerVersion: '0.69.3';
  checkedAt: number;
  metrics: Awaited<ReturnType<typeof prepareNginxArchive>>['metrics'] & { scratchPeak: number };
  secret?: { outcome: 'checked'; findings: SecretFinding[] } | Failure;
  sbom?:
    | { outcome: 'checked'; sbom: ImageSbom }
    | { outcome: 'unsupported'; reason: 'SBOM_INVENTORY_UNKNOWN' }
    | Failure;
  vuln?:
    | {
        outcome: 'checked';
        findings: VulnFinding[];
        db: Readonly<VerifiedDbIdentity>;
        os: { outcome: 'checked' };
        node: { outcome: 'checked' } | Unsupported;
        dbPolicy?: DbPolicyReceipt;
      }
    | ((Failure | Unsupported) & {
        db?: Readonly<VerifiedDbIdentity>;
        os?: Unsupported;
        node?: Unsupported;
        dbPolicy?: DbPolicyReceipt;
      });
};

const failure = (reason: Failure['reason'] = 'SCAN_FAILED'): Failure => ({ outcome: 'failed', reason });

async function verifiedArchive(binding: ArchiveBinding): Promise<void> {
  const file = await open(binding.archivePath, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await file.stat();

    if (
      !before.isFile() ||
      before.size > (publicReceiptLimits(binding.receipt) ?? ARCHIVE_LIMITS).archiveBytes ||
      before.mode & 0o222
    ) {
      throw new Error('Invalid archive');
    }

    const hash = createHash('sha256');
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      hash.update(chunk);
    }
    const after = await file.stat();

    if (
      `sha256:${hash.digest('hex')}` !== binding.receipt.archiveSha256 ||
      before.size !== after.size ||
      before.ino !== after.ino ||
      before.mtimeMs !== after.mtimeMs ||
      before.ctimeMs !== after.ctimeMs
    ) {
      throw new Error('Invalid archive');
    }
  } finally {
    await file.close();
  }
}

async function verifiedDb(options: VulnScanOptions) {
  const result = await preflightVulnDbBundle({
    ...options.trust,
    directory: options.releaseDir,
    policy: options.policy ?? LEGACY_DB_POLICY,
  });
  const mount = await lstat(`${options.cacheDir}/db`);

  if (!mount.isDirectory() || mount.isSymbolicLink()) {
    throw new Error('Invalid DB mount');
  }

  for (const name of ['metadata.json', 'trivy.db']) {
    const source = await stat(`${options.releaseDir}/db/${name}`),
      mounted = await lstat(`${options.cacheDir}/db/${name}`);

    if (
      !mounted.isFile() ||
      mounted.isSymbolicLink() ||
      source.dev !== mounted.dev ||
      source.ino !== mounted.ino
    ) {
      throw new Error('Invalid DB mount');
    }
  }

  return result.identity;
}

async function invoke(
  check: 'secret' | 'sbom' | 'vuln',
  binding: ArchiveBinding,
  directory: string,
  signal: AbortSignal,
): Promise<unknown> {
  await verifiedArchive(binding);

  return runArchiveProcess(check, binding.archivePath, directory, signal);
}

function requireArchiveScanner(): void {
  const binary = spawnSync('/usr/local/bin/trivy', ['--version'], {
    timeout: 5000,
    maxBuffer: 4096,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: '/tmp' },
  });

  if (binary.status !== 0 || !/^Version: 0\.69\.3\r?$/m.test(binary.stdout ?? '')) {
    throw new Error('Archive scanner unavailable');
  }
}

// Internal lifecycle injection exercises runner -> ledger failures without network/Trivy.
// HTTP callers and production options cannot supply these dependencies.
const archiveLifecycle = {
  requireScanner: requireArchiveScanner,
  prepare: prepareNginxArchive,
  invoke,
  verifiedDb,
  audit: auditArchiveScratch,
};
// Internal test seam can tighten, never replace or extend, the production deadline.
type DeadlineLifecycle = { deadlineSignal?: AbortSignal };

// Closed qualification runner: there is intentionally no admission/enable flag.
// Both exact candidates remain unqualified; the old candidate retains the EOL negative proof.
export async function scanNginxArchive(
  checks: Array<'secret' | 'sbom' | 'vuln'>,
  options: {
    signal?: AbortSignal;
    vuln?: VulnScanOptions;
    target?: ArchiveTarget;
    onCheckpoint?: (check: 'secret' | 'sbom' | 'vuln', report: ArchiveScanReport) => boolean;
  },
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
  checks: Array<'secret' | 'sbom' | 'vuln'>,
  options: {
    signal?: AbortSignal;
    vuln?: VulnScanOptions;
    target: PublicImageTarget;
    onCheckpoint?: (check: 'secret' | 'sbom' | 'vuln', report: ArchiveScanReport) => boolean;
  },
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

type ArchiveOs = { Family?: string; Name?: string; EOSL?: boolean };
type VulnOutcome = NonNullable<ArchiveScanReport['vuln']>;

function publicVulnOutcome(
  os: ArchiveOs | undefined,
  raw: Record<string, unknown>,
  targetImage: string,
  binding: ArchiveBinding,
  db: Readonly<VerifiedDbIdentity>,
): VulnOutcome {
  const evidence = publicOs(os);
  // Missing/unknown OS is explicitly not a checked zero; no language
  // inventory absence is inferred from a tag or an omitted analyzer.
  const nodeUnknown: Unsupported = { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' };

  if (!evidence) {
    return {
      outcome: 'unsupported',
      reason: 'OS_UNKNOWN',
      db,
      os: { outcome: 'unsupported', reason: 'OS_UNKNOWN' },
      node: nodeUnknown,
    };
  }

  // Public reports still require valid findings and inventory data for EOL systems.
  const findings = parseVulnFindings(raw, targetImage, 'linux/amd64', binding);
  const results = raw.Results as Array<{ Type?: string; Packages?: unknown[] }>;
  const node = results.some(
    (result) =>
      ['node-pkg', 'npm', 'yarn', 'pnpm'].includes(result.Type ?? '') && (result.Packages?.length ?? 0) > 0,
  );
  const nodeCoverage = node ? { outcome: 'checked' as const } : nodeUnknown;

  if (evidence.eol) {
    return {
      outcome: 'unsupported',
      reason: 'OS_EOL',
      db,
      os: { outcome: 'unsupported', reason: 'OS_EOL' },
      node: nodeUnknown,
    };
  }

  return { outcome: 'checked', findings, db, os: { outcome: 'checked' }, node: nodeCoverage };
}

function nginxVulnOutcome(
  os: ArchiveOs | undefined,
  raw: Record<string, unknown>,
  targetImage: string,
  binding: ArchiveBinding,
  dbBefore: Readonly<VerifiedDbIdentity> | undefined,
  dbAfter: Readonly<VerifiedDbIdentity>,
): VulnOutcome {
  if (
    !os ||
    Array.isArray(os) ||
    os.Family !== 'alpine' ||
    typeof os.Name !== 'string' ||
    !/^3\.[0-9]+\.[0-9]+$/.test(os.Name) ||
    (os.EOSL !== undefined && typeof os.EOSL !== 'boolean')
  ) {
    throw new Error('Invalid OS evidence');
  }

  // Pinned Trivy 0.69.3 omits false EOSL; only a validated true is EOL evidence.
  // Missing/unknown/malformed required OS evidence is failed, not unsupported.
  if (os.EOSL === true) {
    const reason = 'OS_EOL';

    return {
      outcome: 'unsupported',
      reason,
      db: dbBefore,
      os: { outcome: 'unsupported', reason },
      node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_ABSENT' },
    };
  }

  const findings = parseVulnFindings(raw, targetImage, 'linux/amd64', binding);
  const results = raw.Results as Array<{ Type?: string; Packages?: unknown[] }>;
  const node = results.some(
    (result) => result.Type === 'node-pkg' && result.Packages && result.Packages.length > 0,
  );

  return {
    outcome: 'checked',
    findings,
    db: dbAfter,
    os: { outcome: 'checked' },
    node: node ? { outcome: 'checked' } : { outcome: 'unsupported', reason: 'NODE_INVENTORY_ABSENT' },
  };
}

type Lifecycle = Omit<typeof archiveLifecycle, 'prepare'> &
  DeadlineLifecycle & {
    prepare: (signal?: AbortSignal) => ReturnType<typeof prepareNginxArchive>;
  };
type ArchiveCheck = 'secret' | 'sbom' | 'vuln';
type ScanOptions = {
  signal?: AbortSignal;
  vuln?: VulnScanOptions;
  onCheckpoint?: (check: ArchiveCheck, report: ArchiveScanReport) => boolean;
};
type PreparedArchive = Awaited<ReturnType<Lifecycle['prepare']>>;

function validateChecks(checks: ArchiveCheck[]): void {
  const order = ['secret', 'sbom', 'vuln'];

  if (
    !checks.length ||
    checks.length > 3 ||
    checks.some(
      (check, index) =>
        !order.includes(check) || (index > 0 && order.indexOf(checks[index - 1]) >= order.indexOf(check)),
    )
  ) {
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
