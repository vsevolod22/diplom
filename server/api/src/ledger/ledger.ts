import Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { scans } from './schema.js';
import {
  appendFindingReview,
  FindingReviewError,
  findingReviewBasis,
  isReviewableFinding,
  readFindingReview,
  reviewTarget,
  validReviewIds,
  type FindingReview,
  type ReviewPinned,
  type ReviewTarget,
} from './finding-review.js';
import { MAX_FINDINGS, type SecretFinding } from '../worker/secret-findings.js';
import type { ImageSbom } from '../worker/cyclonedx-components.js';
import { MAX_VULN_FINDINGS, PUBLIC_VULN_SOURCES, type VulnFinding } from '../worker/vuln-findings.js';
import {
  PUBLIC_ECOSYSTEMS,
  publicOs,
  publicPackageName,
  publicPackageVersion,
  publicVulnerabilityId,
  type PackageEcosystem,
} from '../worker/public-image-evidence.js';
import { isPublicReceipt, validPublicTarget } from '../oci/public-image-policy.js';
import { plainObject, validateAdvisoryBudget } from '../worker/vuln-advisory.js';
import { NGINX_ARCHIVE_CANDIDATES } from '../oci/bounded-image-archive.js';
import { assertArchiveDbFreshness, validateArchiveReport } from '../worker/archive-result-contract.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import {
  CURRENT_DB_POLICY,
  LEGACY_DB_POLICY,
  DbUsabilityError,
  DbPolicyContractError,
  type CveDbPolicy,
} from '../worker/cve-db-policy.mjs';
import {
  validatePolicyBinding,
  validateDbEvidence,
  finalizeDbEvidence,
  type CveDbEvidence,
} from '../worker/cve-db-evidence.js';
import type { ImageConfigResult } from '../image-config/contract.js';
import { validateConfigReport } from '../image-config/report-contract.js';
import { admittedConfigTarget } from '../oci/pinned-image-config.js';
import {
  localChecksAllowed,
  localReceiptMatches,
  validLocalBinding,
  type LocalExecutionBinding,
} from '../oci/nginx-local-policy.js';
import { parseGitHubCommitUrl, type GitHubCommitReference } from '../github/github-commit-reference.js';
import {
  GITHUB_SCAN_SCOPE,
  GITHUB_SCAN_STAGES,
  type GitHubScan,
  type GitHubScanOutcome,
  type GitHubScanStage,
  type GitHubScanSummary,
} from '../github/github-report.js';
import { ARCHIVE_CHECKS, canonicalChecks, type ArchiveCheck, type ScanCheck } from '../scans/scan-checks.js';
import {
  validateImageTarget,
  type FailureCode,
  type Job,
  type PinnedTarget,
  type ScanIdentity,
  type ScanRow,
  type ScanTargetRow,
} from './ledger-scans.js';
import {
  githubScanSummary,
  insertGitHubScan,
  readOwnedGitHubScan,
  saveGitHubOutcome,
  storedGitHubCommitUrl,
} from './ledger-github.js';
import { configureLedgerConnection, initializeLedgerSchema } from './ledger-migrations.js';
import { chargeAttempt, checkGitHubCapacity, checkScanCapacity } from './ledger-admission.js';
import {
  checkpointIdentity,
  fitArchiveCheckpoint,
  insertCheckpoint,
  mergeArchiveCheckpoints,
  readAttemptCheckpoints,
  type CheckpointRow,
} from './ledger-checkpoints.js';
import {
  attemptLease,
  claimAttempt,
  markAttemptDelivered,
  nextClaim,
  parallelArchiveCandidate,
  rescheduleAttempt,
  runningAttempt,
} from './ledger-outbox.js';
import {
  fitArchiveAdvisories,
  MAX_ARCHIVE_REPORT_BYTES,
  sameArchiveVulnerabilities,
} from './ledger-archive.js';
import {
  ImageReportReader,
  nextResultCursor,
  type SbomPage,
  type SecretCoverage,
  type StoredVulnFinding,
  type VulnDataset,
  type VulnPage,
} from './ledger-image-reports.js';
import {
  saveCombined,
  saveConfig,
  saveSingleFailure,
  saveSingleSbom,
  saveSingleSecret,
  saveSingleVuln,
  type CheckedPayload,
  type CombinedOutcome,
} from './ledger-image-writes.js';
import {
  imageScanSummary,
  pruneScanHistory,
  ScanHistoryReader,
  type ScanHistoryPage,
} from './ledger-history.js';

export type { CombinedOutcome, Job, PinnedTarget, VulnDataset };
export { parallelArchiveCandidate };
export { AdmissionLimited } from './ledger-admission.js';

export class IdempotencyConflict extends Error {}
const MAX_SBOM_COMPONENTS = 1000;
const IMAGE_IDENTITY_KEYS = ['registry', 'repository', 'digest', 'platform'] as const;
const vulnSources = new Set([
  'unknown',
  'alpine',
  'nvd',
  'ghsa',
  'npm',
  'nodejs-security-wg',
  'osv',
  'cve',
  'redhat',
  'ubuntu',
  'photon',
  'amazon',
  'oracle-oval',
  'julia',
  'alma',
  'azure',
  'rocky',
  'cbl-mariner',
  'bitnami',
  'ruby-advisory-db',
  'bottlerocket',
]);
const sbomIdentifier = (value: unknown, max: number): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= max &&
  /^[A-Za-z0-9@][A-Za-z0-9@._+/-]*$/.test(value);
const sbomObject = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  plainObject(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));

type ProgressOutcome = 'checked' | 'failed' | 'unsupported' | 'skipped' | 'not_authorized';
export type ScanProgress = {
  basis: 'durable-outcomes-v1';
  requestedChecks: ScanCheck[];
  outcomes: Partial<Record<ScanCheck, ProgressOutcome | null>>;
  resolvedChecks: number;
  checkedChecks: number;
};
export type ScanStatusSnapshot = {
  scan: NonNullable<ReturnType<ScanLedger['snapshot']>>;
  createdAt: string | null;
  checks: readonly ScanCheck[];
  progress: ScanProgress | undefined;
  config: ImageConfigResult | undefined;
  archive: ArchiveScanReport | undefined;
};
// Keep result validation in the ledger source tracked by task2-qualification-run.ts.
function validateSecretResult(item: Extract<CombinedOutcome, { check: 'secret' }>): void {
  if (!Array.isArray(item.findings) || item.findings.length > MAX_FINDINGS) {
    throw new TypeError('Invalid secret result');
  }

  const ids = new Set<string>();
  for (const f of item.findings) {
    if (
      !sbomObject(f, ['findingId', 'ruleId', 'line', 'evidenceRef']) ||
      typeof f.findingId !== 'string' ||
      !/^secret-\d+-\d+$/.test(f.findingId) ||
      typeof f.ruleId !== 'string' ||
      !/^[A-Za-z0-9._-]{1,80}$/.test(f.ruleId) ||
      typeof f.evidenceRef !== 'string' ||
      !/^result-\d+-secret-\d+$/.test(f.evidenceRef) ||
      (f.line !== null && (!Number.isSafeInteger(f.line) || (f.line as number) < 0)) ||
      ids.has(f.findingId)
    ) {
      throw new TypeError('Invalid secret finding');
    }

    ids.add(f.findingId);
  }
}

function validateSbomHeader(
  sbom: ImageSbom,
  archiveImage?: string,
  publicReceipt?: ArchiveScanReport['receipt'],
): void {
  if (
    !sbomObject(sbom, ['image', 'platform', 'os', 'components']) ||
    typeof sbom.image !== 'string' ||
    !(archiveImage
      ? sbom.image === archiveImage
      : /^registry-1\.docker\.io\/library\/alpine@sha256:[a-f0-9]{64}$/.test(sbom.image)) ||
    sbom.platform !== 'linux/amd64' ||
    !sbomObject(sbom.os, ['name', 'version']) ||
    (publicReceipt
      ? !publicOs({ Family: sbom.os.name, Name: sbom.os.version })
      : sbom.os.name !== 'alpine' || !sbomIdentifier(sbom.os.version, 80)) ||
    !Array.isArray(sbom.components) ||
    sbom.components.length < 1 ||
    sbom.components.length > MAX_SBOM_COMPONENTS
  ) {
    throw new TypeError('Invalid SBOM');
  }
}

function validateSbomComponents(
  components: ImageSbom['components'],
  publicReceipt?: ArchiveScanReport['receipt'],
): void {
  const seen = new Set<string>();
  for (const component of components) {
    if (
      !sbomObject(component, ['ecosystem', 'name', 'version']) ||
      (publicReceipt
        ? !(PUBLIC_ECOSYSTEMS as readonly unknown[]).includes(component.ecosystem) ||
          !publicPackageName(component.name, component.ecosystem as PackageEcosystem) ||
          !publicPackageVersion(component.version)
        : (component.ecosystem !== 'apk' && component.ecosystem !== 'npm') ||
          !sbomIdentifier(component.name, 128) ||
          !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._+-]*$/.test(component.name) ||
          !sbomIdentifier(component.version, 80))
    ) {
      throw new TypeError('Invalid SBOM component');
    }

    const key = JSON.stringify([component.ecosystem, component.name, component.version]);

    if (seen.has(key)) {
      throw new TypeError('Duplicate SBOM component');
    }

    seen.add(key);
  }
}

function validateVulnerabilityResult(
  item: Extract<CombinedOutcome, { check: 'vuln' }>,
  policy: CveDbPolicy,
  sources: ReadonlySet<string>,
  archiveImage?: string,
  publicReceipt?: ArchiveScanReport['receipt'],
): void {
  if (policy === CURRENT_DB_POLICY) {
    validateDbEvidence(item.dbEvidence, policy);
  }

  if (
    typeof item.image !== 'string' ||
    !(archiveImage
      ? item.image === archiveImage
      : /^registry-1\.docker\.io\/library\/alpine@sha256:[a-f0-9]{64}$/.test(item.image)) ||
    !Array.isArray(item.findings) ||
    item.findings.length > MAX_VULN_FINDINGS
  ) {
    throw new TypeError('Invalid vulnerability result');
  }

  const seen = new Set<string>();
  for (const f of item.findings) {
    if (
      !sbomObject(f, [
        'findingId',
        'cveId',
        'ecosystem',
        'packageName',
        'installedVersion',
        'severity',
        'severitySources',
        'provenanceRef',
        'fixedVersion',
        ...(Object.hasOwn(f, 'advisory') ? ['advisory'] : []),
      ]) ||
      typeof f.cveId !== 'string' ||
      (publicReceipt
        ? !publicVulnerabilityId(f.cveId, f.ecosystem)
        : !/^CVE-[0-9]{4}-[0-9]{4,12}$/.test(f.cveId)) ||
      (publicReceipt
        ? !(PUBLIC_ECOSYSTEMS as readonly unknown[]).includes(f.ecosystem) ||
          !publicPackageName(f.packageName, f.ecosystem) ||
          !publicPackageVersion(f.installedVersion) ||
          (f.fixedVersion !== null && !publicPackageVersion(f.fixedVersion))
        : (f.ecosystem !== 'apk' && f.ecosystem !== 'npm') ||
          typeof f.packageName !== 'string' ||
          f.packageName.length > 128 ||
          !(
            f.ecosystem === 'apk'
              ? /^[a-z0-9][a-z0-9._+-]{0,127}$/
              : /^(?:@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._-]*)$/
          ).test(f.packageName) ||
          typeof f.installedVersion !== 'string' ||
          !/^[A-Za-z0-9][A-Za-z0-9._+~:-]{0,79}$/.test(f.installedVersion) ||
          (f.fixedVersion !== null &&
            (typeof f.fixedVersion !== 'string' ||
              !/^[A-Za-z0-9][A-Za-z0-9._+~:-]{0,79}$/.test(f.fixedVersion)))) ||
      !['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(f.severity) ||
      typeof f.provenanceRef !== 'string' ||
      !/^target-[a-f0-9]{64}$/.test(f.provenanceRef) ||
      !Array.isArray(f.severitySources) ||
      f.severitySources.length < 1 ||
      f.severitySources.length > sources.size ||
      f.severitySources.some(
        (source, i) =>
          typeof source !== 'string' || !sources.has(source) || (i > 0 && f.severitySources[i - 1] >= source),
      )
    ) {
      throw new TypeError('Invalid vulnerability finding');
    }

    const key = JSON.stringify([
      ...(archiveImage ? [archiveImage, 'linux/amd64', 'vuln'] : []),
      f.ecosystem,
      f.provenanceRef,
      f.cveId,
      f.packageName,
      f.installedVersion,
    ]);

    if (f.findingId !== `vuln-${createHash('sha256').update(key).digest('hex')}` || seen.has(key)) {
      throw new TypeError('Invalid or duplicate vulnerability finding');
    }

    seen.add(key);
  }
  validateAdvisoryBudget(item.findings);
}

function validateCombined(
  outcomes: CombinedOutcome[],
  archiveImage?: string,
  policy: CveDbPolicy = LEGACY_DB_POLICY,
  publicReceipt?: ArchiveScanReport['receipt'],
): void {
  // Only a complete validated receipt selects the expanded normalized contract.
  if (
    publicReceipt &&
    (!isPublicReceipt(publicReceipt) ||
      archiveImage !== `${publicReceipt.registry}/${publicReceipt.repository}@${publicReceipt.digest}`)
  ) {
    throw new TypeError('Invalid public archive context');
  }

  const sources = publicReceipt ? new Set(PUBLIC_VULN_SOURCES) : vulnSources;

  if (
    !Array.isArray(outcomes) ||
    outcomes.length < 1 ||
    outcomes.length > ARCHIVE_CHECKS.length ||
    outcomes.some(
      (item) =>
        !sbomObject(
          item,
          item?.outcome === 'failed'
            ? ['check', 'outcome', 'errorCode']
            : item?.check === 'sbom'
              ? ['check', 'outcome', 'sbom', 'scannerVersion']
              : item?.check === 'vuln'
                ? [
                    'check',
                    'outcome',
                    'image',
                    'findings',
                    'scannerVersion',
                    ...(policy === CURRENT_DB_POLICY ? ['dbEvidence'] : []),
                  ]
                : ['check', 'outcome', 'findings', 'scannerVersion'],
        ),
    )
  ) {
    throw new TypeError('Invalid combined result');
  }

  for (const item of outcomes) {
    if (!ARCHIVE_CHECKS.includes(item.check)) {
      throw new TypeError('Invalid combined check');
    }

    if (item.outcome === 'failed') {
      if (!['SCAN_FAILED', 'SCAN_TIMEOUT', 'SCAN_UNAVAILABLE'].includes(item.errorCode)) {
        throw new TypeError('Invalid failure code');
      }

      continue;
    }

    if (item.outcome !== 'checked' || item.scannerVersion !== '0.69.3') {
      throw new TypeError('Invalid scanner version');
    }

    if (item.check === 'secret') {
      validateSecretResult(item);
    } else if (item.check === 'sbom') {
      const { sbom } = item;
      validateSbomHeader(sbom, archiveImage, publicReceipt);
      validateSbomComponents(sbom.components, publicReceipt);
    } else {
      validateVulnerabilityResult(item, policy, sources, archiveImage, publicReceipt);
    }
  }
}

function validateStoredArchive(
  report: ArchiveScanReport,
  policy: CveDbPolicy = LEGACY_DB_POLICY,
): { requested: ArchiveCheck[]; checked: CombinedOutcome[] } {
  const requested = ARCHIVE_CHECKS.filter((check) => Object.hasOwn(report, check));
  validateArchiveReport(report, requested, policy);
  assertArchiveDbFreshness(report, report.checkedAt, policy);
  const image = `${report.receipt.registry}/${report.receipt.repository}@${report.receipt.digest}`;
  const checked: CombinedOutcome[] = [];

  if (report.secret?.outcome === 'checked') {
    checked.push({
      check: 'secret',
      outcome: 'checked',
      findings: report.secret.findings,
      scannerVersion: report.scannerVersion,
    });
  }

  if (report.sbom?.outcome === 'checked') {
    const sbom = report.sbom.sbom;
    const { image, platform, os, components } = sbom;
    // Validate the ordinary SBOM projection without changing the archive payload that gets serialized.
    checked.push({
      check: 'sbom',
      outcome: 'checked',
      scannerVersion: report.scannerVersion,
      sbom: Object.hasOwn(sbom, 'dependencyGraph') ? { image, platform, os, components } : sbom,
    });
  }

  if (report.vuln?.outcome === 'checked') {
    if (
      !sbomObject(report.vuln, [
        'outcome',
        'findings',
        'db',
        'os',
        'node',
        ...(policy === CURRENT_DB_POLICY ? ['dbPolicy'] : []),
      ]) ||
      !sbomObject(report.vuln.os, ['outcome']) ||
      report.vuln.os.outcome !== 'checked' ||
      !(
        (sbomObject(report.vuln.node, ['outcome']) && report.vuln.node.outcome === 'checked') ||
        (sbomObject(report.vuln.node, ['outcome', 'reason']) &&
          report.vuln.node.outcome === 'unsupported' &&
          report.vuln.node.reason ===
            (isPublicReceipt(report.receipt) ? 'NODE_INVENTORY_UNKNOWN' : 'NODE_INVENTORY_ABSENT'))
      )
    ) {
      throw new TypeError('Invalid archive coverage');
    }

    checked.push({
      check: 'vuln',
      outcome: 'checked',
      image,
      findings: report.vuln.findings,
      scannerVersion: report.scannerVersion,
    });
  }

  if (checked.length) {
    validateCombined(
      checked,
      image,
      LEGACY_DB_POLICY,
      isPublicReceipt(report.receipt) ? report.receipt : undefined,
    );
  }

  return { requested, checked };
}

type EnqueueResult = { scanId: string; created: boolean };
type CancelResult = 'cancelled' | 'already_cancelled' | 'conflict' | 'not_found';

function matchesImageRequest(existing: ScanRow, target: PinnedTarget): boolean {
  if (existing.scope === GITHUB_SCAN_SCOPE) {
    return false;
  }

  if (target.fingerprint !== undefined) {
    return existing.fingerprint === target.fingerprint;
  }

  // Legacy callers identify a request by its resolved image and platform.
  const sameRepository = existing.registry === target.registry && existing.repository === target.repository;
  const sameBuild = existing.digest === target.digest && existing.platform === target.platform;

  return sameRepository && sameBuild;
}

function finalizeVulnResult(item: Extract<CheckedPayload, { check: 'vuln' }>, now: number): CombinedOutcome {
  try {
    return { ...item, dbEvidence: finalizeDbEvidence(item.dbEvidence!, now) };
  } catch (error) {
    if (!(error instanceof DbUsabilityError)) {
      throw error;
    }

    return { check: 'vuln', outcome: 'failed', errorCode: 'SCAN_UNAVAILABLE' };
  }
}

function finalizeArchiveReport(
  report: ArchiveScanReport,
  policy: CveDbPolicy,
  now: number,
  stage: 'checkpoint' | 'final',
): ArchiveScanReport {
  if (stage === 'checkpoint' && report.checkedAt > now) {
    throw new TypeError('Future archive checkpoint');
  }

  // A checkpoint can record expiry for either policy. A legacy final write
  // must still roll back on expiry; only a new policy receipt can downgrade it.
  let allowExpiry = stage === 'checkpoint';
  try {
    if (policy === CURRENT_DB_POLICY && report.vuln && report.vuln.outcome !== 'failed' && report.vuln.db) {
      allowExpiry = true;
      const evidence = finalizeDbEvidence(
        { db: report.vuln.db, checkedAt: report.checkedAt, dbPolicy: report.vuln.dbPolicy! },
        now,
      );

      return { ...report, vuln: { ...report.vuln, dbPolicy: evidence.dbPolicy } };
    }

    assertArchiveDbFreshness(report, now, policy);

    return report;
  } catch (error) {
    if (!allowExpiry || !(error instanceof DbUsabilityError)) {
      throw error;
    }

    return { ...report, vuln: { outcome: 'failed', reason: 'DB_UNAVAILABLE' } };
  }
}

function deliveredScanTarget(db: Database.Database, scanId: string): ScanTargetRow {
  const query = 'SELECT registry, repository, digest, platform, checks, scope FROM scans WHERE id = ?';

  return db.prepare<[string], ScanTargetRow>(query).get(scanId)!;
}

export class ScanLedger {
  private readonly db: Database.Database;
  private readonly orm: ReturnType<typeof drizzle>;
  readonly supportsFindingReviews: boolean;

  constructor(
    filename: string,
    private readonly clock: () => number = () => Date.now(),
    options: { initializeFindingReviews?: boolean } = {},
  ) {
    this.db = new Database(filename, { timeout: 5000 });
    try {
      configureLedgerConnection(this.db);
      this.supportsFindingReviews = this.immediate(() => initializeLedgerSchema(this.db, options));
      this.db.pragma('foreign_keys = ON');
      this.orm = drizzle(this.db);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private immediate<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');

    try {
      const value = operation();

      this.db.exec('COMMIT');

      return value;
    } catch (error) {
      if (this.db.inTransaction) {
        this.db.exec('ROLLBACK');
      }

      throw error;
    }
  }

  findByKey(
    subject: string,
    idempotencyKey: string,
  ): { scanId: string; digest: string; platform: string; fingerprint: string | null } | undefined {
    const [row] = this.orm
      .select({
        id: scans.id,
        digest: scans.digest,
        platform: scans.platform,
        fingerprint: scans.fingerprint,
      })
      .from(scans)
      .where(
        and(
          eq(scans.subject, subject),
          eq(scans.idempotencyKey, idempotencyKey),
          ne(scans.scope, GITHUB_SCAN_SCOPE),
        ),
      )
      .all();

    if (row) {
      this.cvePolicy(row.id);
    }

    return row
      ? { scanId: row.id, digest: row.digest, platform: row.platform, fingerprint: row.fingerprint }
      : undefined;
  }

  // Cheap durable preflight avoids expensive registry requests during a burst.
  // The authoritative admission check is repeated in enqueue under BEGIN IMMEDIATE.
  checkAdmission(subject: string): void {
    checkScanCapacity(this.db, subject);
  }

  reserveAttempt(subject: string, now = Date.now()): void {
    if (!/^[A-Za-z0-9:_-]{1,128}$/.test(subject)) {
      throw new TypeError('Invalid subject');
    }

    this.immediate(() => chargeAttempt(this.db, subject, now));
  }

  enqueue(target: PinnedTarget): EnqueueResult {
    validateImageTarget(target);

    return this.immediate(() => {
      const existing = this.findRequest(target.subject, target.idempotencyKey);

      if (existing) {
        return this.replayImageRequest(existing, target);
      }

      this.checkAdmission(target.subject);

      const scanId = randomUUID();

      this.insertImageScan(scanId, target);
      this.bindCvePolicy(scanId, target);

      if (target.executionProfile) {
        this.saveExecutionProfile(scanId, target.executionProfile);
      }

      if (target.imageTag !== undefined) {
        this.saveRequestedTag(scanId, target.imageTag);
      }

      this.queueScan(scanId);
      this.auditImageAdmission(scanId, target);

      return { scanId, created: true };
    });
  }

  private findRequest(subject: string, key: string): ScanRow | undefined {
    const query = `
      SELECT id, registry, repository, digest, platform,
             fingerprint, scope, checks
      FROM scans
      WHERE subject = ? AND idempotency_key = ?
    `;

    return this.db.prepare<[string, string], ScanRow>(query).get(subject, key);
  }

  private replayImageRequest(existing: ScanRow, target: PinnedTarget): EnqueueResult {
    if (!matchesImageRequest(existing, target)) {
      throw new IdempotencyConflict('Idempotency key used for another request');
    }

    this.cvePolicy(existing.id);

    return { scanId: existing.id, created: false };
  }

  private insertImageScan(scanId: string, target: PinnedTarget): void {
    const query = `
      INSERT INTO scans (
        id, subject, idempotency_key, registry, repository, digest,
        platform, state, fingerprint, checks, scope
      ) VALUES (
        @scanId, @subject, @idempotencyKey, @registry, @repository, @digest,
        @platform, 'queued', @fingerprint, @checks, @scope
      )
    `;

    this.db.prepare(query).run({
      scanId,
      subject: target.subject,
      idempotencyKey: target.idempotencyKey,
      registry: target.registry,
      repository: target.repository,
      digest: target.digest,
      platform: target.platform,
      fingerprint: target.fingerprint ?? null,
      checks: target.checks ?? '[]',
      scope: target.scope ?? 'image',
    });
  }

  private saveExecutionProfile(scanId: string, profile: LocalExecutionBinding): void {
    this.db
      .prepare('INSERT INTO scan_execution_profiles(scan_id, binding) VALUES (?, ?)')
      .run(scanId, JSON.stringify(profile));
  }

  private bindCvePolicy(scanId: string, target: PinnedTarget): void {
    const checks = canonicalChecks(target.checks ?? '');

    if (!checks?.includes('vuln')) {
      if (target.cvePolicy !== undefined) {
        throw new DbPolicyContractError();
      }

      return;
    }

    const binding = validatePolicyBinding({
      policy: target.cvePolicy ?? LEGACY_DB_POLICY,
      resultContractVersion: target.cvePolicy === CURRENT_DB_POLICY ? 2 : 1,
    });

    this.db
      .prepare('INSERT INTO scan_cve_policy(scan_id, policy, result_contract_version) VALUES (?, ?, ?)')
      .run(scanId, binding.policy, binding.resultContractVersion);
  }

  private saveRequestedTag(scanId: string, tag: string): void {
    // Keep v15 databases unchanged on open/read until the first tagged request commits.
    this.db.exec(`CREATE TABLE IF NOT EXISTS scan_requested_tags (
      scan_id TEXT PRIMARY KEY REFERENCES scans(id) ON DELETE CASCADE,
      tag TEXT NOT NULL CHECK(length(tag) BETWEEN 1 AND 128)
    );`);
    this.db.prepare('INSERT INTO scan_requested_tags(scan_id, tag) VALUES (?, ?)').run(scanId, tag);
  }

  private auditImageAdmission(scanId: string, target: PinnedTarget): void {
    // Only the canonical Alpine identity may appear in the audit log.
    const isAlpine = target.registry === 'registry-1.docker.io' && target.repository === 'library/alpine';
    this.audit(target.subject, isAlpine ? 'alpine' : 'unknown', 'image', 'accepted', 'CREATED', scanId);
  }

  enqueueGitHubScan(
    subject: string,
    idempotencyKey: string,
    reference: GitHubCommitReference,
  ): EnqueueResult {
    if (
      typeof subject !== 'string' ||
      !/^[A-Za-z0-9:_-]{1,128}$/.test(subject) ||
      typeof idempotencyKey !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(idempotencyKey)
    ) {
      throw new TypeError('Invalid GitHub scan identity');
    }

    const target = parseGitHubCommitUrl(reference.url);

    if (
      !target ||
      target.url !== reference.url ||
      target.owner !== reference.owner ||
      target.repository !== reference.repository ||
      target.commitSha !== reference.commitSha
    ) {
      throw new TypeError('Invalid GitHub scan target');
    }

    // A colon keeps this key outside the legacy image request grammar.
    const key = `${GITHUB_SCAN_SCOPE}:${idempotencyKey}`;
    const repository = `${target.owner}/${target.repository}`;

    return this.immediate(() => {
      const existing = this.findRequest(subject, key);

      if (existing) {
        if (existing.scope !== GITHUB_SCAN_SCOPE || storedGitHubCommitUrl(existing) !== target.url) {
          throw new IdempotencyConflict('Idempotency key used for another request');
        }

        return { scanId: existing.id, created: false };
      }

      this.checkAdmission(subject);
      checkGitHubCapacity(this.db, subject);
      chargeAttempt(this.db, subject, this.clock());

      const scanId = randomUUID();
      insertGitHubScan(this.db, scanId, subject, key, repository, target.commitSha);
      this.queueScan(scanId);

      return { scanId, created: true };
    });
  }

  private queueScan(scanId: string): void {
    this.db.prepare('INSERT INTO outbox (scan_id) VALUES (?)').run(scanId);
    this.event(scanId, 'queued');
  }

  pending(): Array<{ scanId: string; digest: string; platform: string }> {
    return this.db
      .prepare(
        `SELECT scans.id AS scanId, digest, platform FROM scans
      JOIN outbox ON outbox.scan_id = scans.id WHERE delivered_at IS NULL ORDER BY scans.created_at, scans.id`,
      )
      .all() as Array<{ scanId: string; digest: string; platform: string }>;
  }

  claim(
    now = Date.now(),
    leaseMs = 60_000,
    archiveLeaseMs?: number,
    requiredHeadScope?: typeof GITHUB_SCAN_SCOPE | 'public-archive',
    publicImagePolicy = false,
  ): Job | undefined {
    if (
      archiveLeaseMs !== undefined &&
      (!Number.isSafeInteger(archiveLeaseMs) || archiveLeaseMs < 1 || archiveLeaseMs > 627_000)
    ) {
      throw new TypeError('Invalid archive lease');
    }

    return this.immediate(() => {
      const row = nextClaim(this.db, now);

      // Check the head inside the same transaction. A GitHub batch cannot skip
      // an older image or acquire its lease before the scanner is available.
      if (!row || (requiredHeadScope === GITHUB_SCAN_SCOPE && row.scope !== requiredHeadScope)) {
        return undefined;
      }

      // Never lease (or skip over) an incompatible FIFO head.
      if (
        requiredHeadScope === 'public-archive' &&
        (!publicImagePolicy || !parallelArchiveCandidate(row) || this.executionProfile(row.scanId))
      ) {
        return undefined;
      }

      const cvePolicy = this.cvePolicy(row.scanId);
      const leaseToken = randomUUID();
      claimAttempt(this.db, row, leaseToken, { now, leaseMs, archiveLeaseMs, publicImagePolicy });
      this.event(row.scanId, 'running');
      const executionProfile = this.executionProfile(row.scanId);

      return {
        ...row,
        attempts: row.attempts + 1,
        leaseToken,
        ...(executionProfile ? { executionProfile } : {}),
        ...(cvePolicy ? { cvePolicy } : {}),
      };
    });
  }

  /** True only for the exact immutable claim, before revocation or wall-clock expiry. */
  checkpointActive(job: Job): boolean {
    const context = this.configAttemptContext(job.scanId, job.attempts);

    return (
      !!job.leaseToken &&
      !!context &&
      isDeepStrictEqual(context.job, job) &&
      this.liveLease(job.scanId, job.attempts, job.leaseToken)
    );
  }

  private liveLease(scanId: string, attempts: number, leaseToken: string | undefined): boolean {
    return this.liveAttemptTime(scanId, attempts, leaseToken) !== undefined;
  }

  private liveAttemptTime(
    scanId: string,
    attempts: number,
    leaseToken: string | undefined,
  ): number | undefined {
    if (typeof leaseToken !== 'string' || !leaseToken) {
      return undefined;
    }

    const row = attemptLease(this.db, scanId, attempts, leaseToken);

    if (!row) {
      return undefined;
    }

    const now = this.clock();

    return row.leaseUntil > now ? now : undefined;
  }

  private publicConfigTarget(job: ScanIdentity & Pick<Job, 'scope' | 'executionProfile'>): boolean {
    // Explicit OCI public composition, not a widening of the default legacy guard.
    return !job.executionProfile && validPublicTarget(job) && admittedConfigTarget(job, true);
  }

  private validateArchiveJob(
    job: ScanIdentity & Pick<Job, 'scope'>,
    report: ArchiveScanReport,
    binding: LocalExecutionBinding | undefined,
  ): void {
    const publicImage = isPublicReceipt(report.receipt);
    const target = publicImage
      ? report.receipt
      : NGINX_ARCHIVE_CANDIDATES.find((candidate) => candidate.digest === report.receipt.digest);

    if (!target || job.scope !== 'image' || IMAGE_IDENTITY_KEYS.some((key) => job[key] !== target[key])) {
      throw new TypeError('Archive job mismatch');
    }

    if (
      binding &&
      (publicImage ||
        !validLocalBinding(binding) ||
        !localReceiptMatches(report.receipt, report.scannerVersion))
    ) {
      throw new TypeError('Execution receipt mismatch');
    }
  }

  /** Accept only complete sanitized adapter outcomes, never scanner stdout or fragments. */
  checkpointCombined(job: Job, outcome: CombinedOutcome): boolean {
    return this.checkpoint(job, outcome.check, 'combined', outcome);
  }

  checkpointConfig(job: Job, report: ImageConfigResult): boolean {
    return this.checkpoint(job, 'config', 'config', report);
  }

  /** The envelope contains exactly one completed check and its verified archive receipt. */
  checkpointArchive(job: Job, check: ArchiveCheck, report: ArchiveScanReport): boolean {
    return this.checkpoint(job, check, 'archive', report);
  }

  private validateCheckpoint(
    job: Job,
    check: ScanCheck,
    kind: CheckpointRow['kind'],
    payload: unknown,
  ): void {
    const requested = canonicalChecks(job.checks);

    if (!requested?.includes(check) || job.scope !== 'image') {
      throw new TypeError('Checkpoint job mismatch');
    }

    const policy = this.cvePolicy(job.scanId) ?? LEGACY_DB_POLICY;

    if (kind === 'config') {
      if (check !== 'config' || !(admittedConfigTarget(job) || this.publicConfigTarget(job))) {
        throw new TypeError('Checkpoint config target mismatch');
      }

      validateConfigReport(payload, job, true);
    } else if (kind === 'combined') {
      const item = payload as CombinedOutcome;
      validateCombined([item], undefined, policy);
      const image = `${job.registry}/${job.repository}@${job.digest}`;

      if (
        item.check !== check ||
        !admittedConfigTarget(job) ||
        job.repository !== 'library/alpine' ||
        job.platform !== 'linux/amd64' ||
        (item.outcome === 'checked' &&
          ((item.check === 'sbom' && (item.sbom.image !== image || item.sbom.platform !== job.platform)) ||
            (item.check === 'vuln' && item.image !== image)))
      ) {
        throw new TypeError('Checkpoint image mismatch');
      }
    } else {
      const report = payload as ArchiveScanReport;
      const { requested: included } = validateStoredArchive(report, policy);

      if (
        included.length !== 1 ||
        included[0] !== check ||
        IMAGE_IDENTITY_KEYS.some((key) => report.receipt[key] !== job[key])
      ) {
        throw new TypeError('Checkpoint archive mismatch');
      }

      const binding = this.executionProfile(job.scanId);
      this.validateArchiveJob(job, report, binding);

      if (
        binding &&
        (!validLocalBinding(binding) ||
          !localChecksAllowed(requested.filter((c) => c !== 'config')) ||
          !localReceiptMatches(report.receipt, report.scannerVersion))
      ) {
        throw new TypeError('Execution receipt mismatch');
      }
    }
  }

  private checkpoint(job: Job, check: ScanCheck, kind: CheckpointRow['kind'], payload: unknown): boolean {
    return this.immediate(() => {
      const context = this.configAttemptContext(job.scanId, job.attempts);

      if (!job.leaseToken || !context || !isDeepStrictEqual(context.job, job)) {
        return false;
      }

      const committedAt = this.liveAttemptTime(job.scanId, job.attempts, job.leaseToken);

      if (committedAt === undefined) {
        return false;
      }

      this.validateCheckpoint(job, check, kind, payload);
      const policy = this.cvePolicy(job.scanId) ?? LEGACY_DB_POLICY;

      // Freeze the authoritative DB evaluation now, not at cancellation/read time.
      if (kind === 'combined') {
        const item = payload as CombinedOutcome;

        if (item.check === 'vuln' && item.outcome === 'checked' && policy === CURRENT_DB_POLICY) {
          payload = finalizeVulnResult(item, committedAt);
        }
      } else if (kind === 'archive') {
        payload = finalizeArchiveReport(payload as ArchiveScanReport, policy, committedAt, 'checkpoint');
      }

      const rows = this.checkpointRows(job.scanId);

      // First complete result wins; even a valid second result cannot rewrite evidence.
      if (rows.some((row) => row.check === check)) {
        return false;
      }

      if (kind === 'archive') {
        payload = fitArchiveCheckpoint(rows, payload as ArchiveScanReport);
      }

      this.validateCheckpoint(job, check, kind, payload);
      insertCheckpoint(this.db, context.subject, job, check, kind, payload, committedAt);

      return true;
    });
  }

  private checkpointRows(scanId: string): CheckpointRow[] {
    return readAttemptCheckpoints(this.db, scanId);
  }

  private validatedCheckpoint(scanId: string, row: CheckpointRow): { job: Job; payload: unknown } {
    const identity = checkpointIdentity(row);
    const { job } = identity;
    // Expiry prevents NEW writes, but does not erase a previously committed checkpoint.
    // Retry clears the token and replacement claim deletes the old attempt's rows.
    const context = this.configAttemptContext(scanId, job.attempts);

    if (!context || !isDeepStrictEqual(context, identity)) {
      throw new TypeError('Invalid stored checkpoint identity');
    }

    const payload: unknown = JSON.parse(row.body);
    this.validateCheckpoint(job, row.check, row.kind, payload);

    return { job, payload };
  }

  private assertArchiveCheckpointConsistency(
    scanId: string,
    report: ArchiveScanReport,
    config: ImageConfigResult | undefined,
    policy: CveDbPolicy,
    evaluatedAt: number,
  ): void {
    for (const row of this.checkpointRows(scanId)) {
      const { payload } = this.validatedCheckpoint(scanId, row);

      if (row.kind === 'config') {
        if (!isDeepStrictEqual(payload, config)) {
          throw new TypeError('Archive config checkpoint mismatch');
        }

        continue;
      }

      if (row.kind !== 'archive') {
        throw new TypeError('Archive checkpoint kind mismatch');
      }

      const accepted = payload as ArchiveScanReport;

      if (
        !isDeepStrictEqual(accepted.receipt, report.receipt) ||
        accepted.scannerVersion !== report.scannerVersion
      ) {
        throw new TypeError('Archive checkpoint receipt mismatch');
      }

      const check = row.check as ArchiveCheck;

      if (check !== 'vuln') {
        if (!isDeepStrictEqual(accepted[check], report[check])) {
          throw new TypeError('Archive checkpoint outcome mismatch');
        }

        continue;
      }

      const previous = accepted.vuln,
        final = report.vuln;

      // A failed label alone is not expiry evidence. Independently reevaluate the
      // accepted DB, never a replacement supplied by the returned report.
      if (
        previous &&
        previous.outcome !== 'failed' &&
        previous.db &&
        final?.outcome === 'failed' &&
        final.reason === 'DB_UNAVAILABLE'
      ) {
        // A backward clock jump can make an otherwise valid DB appear future-dated.
        if (accepted.checkedAt > evaluatedAt) {
          throw new DbPolicyContractError();
        }

        try {
          assertArchiveDbFreshness(accepted, evaluatedAt, policy);
        } catch (error) {
          if (!(error instanceof DbUsabilityError)) {
            throw error;
          }

          continue;
        }
      }

      if (!sameArchiveVulnerabilities(previous, final, policy)) {
        throw new TypeError('Archive checkpoint outcome mismatch');
      }
    }
  }

  private publishCheckpoints(scanId: string): void {
    const rows = this.checkpointRows(scanId);
    const archives: ArchiveScanReport[] = [];
    for (const row of rows) {
      const { job, payload } = this.validatedCheckpoint(scanId, row);

      if (row.kind === 'config') {
        saveConfig(this.db, scanId, job.attempts, payload as ImageConfigResult);
        this.db
          .prepare("UPDATE scan_check_results SET checked_at=? WHERE scan_id=? AND check_name='config'")
          .run(new Date(row.committedAt).toISOString(), scanId);
      } else if (row.kind === 'combined') {
        saveCombined(
          this.db,
          scanId,
          job.attempts,
          [payload as CombinedOutcome],
          job.platform,
          this.cvePolicy(scanId) ?? LEGACY_DB_POLICY,
          row.committedAt,
        );
      } else {
        archives.push(payload as ArchiveScanReport);
      }
    }

    if (archives.length) {
      const report = mergeArchiveCheckpoints(archives);
      validateStoredArchive(report, this.cvePolicy(scanId) ?? LEGACY_DB_POLICY);
      this.db
        .prepare(
          `INSERT INTO scan_archive_results(scan_id,attempt,report)
        SELECT scan_id,attempts,? FROM outbox WHERE scan_id=?`,
        )
        .run(JSON.stringify(report), scanId);
    }
  }

  cancel(scanId: string, subject: string): CancelResult {
    return this.cancelOwnedScan(scanId, subject, false);
  }

  cancelGitHubScan(scanId: string, subject: string): CancelResult {
    return this.cancelOwnedScan(scanId, subject, true);
  }

  private cancelOwnedScan(scanId: string, subject: string, githubOnly: boolean): CancelResult {
    return this.immediate(() => {
      const ownerScope = `id=? AND subject=? AND scope ${githubOnly ? '=' : '<>'} ?`;
      const row = this.db
        .prepare(`SELECT state FROM scans WHERE ${ownerScope}`)
        .get(scanId, subject, GITHUB_SCAN_SCOPE) as { state: string } | undefined;

      if (!row) {
        return 'not_found';
      }

      if (row.state === 'cancelled') {
        return 'already_cancelled';
      }

      if (row.state !== 'queued' && row.state !== 'running') {
        return 'conflict';
      }

      if (!githubOnly) {
        this.publishCheckpoints(scanId);
      }

      const changed = this.db
        .prepare(
          `UPDATE scans SET state='cancelled',terminal_at=CURRENT_TIMESTAMP
        WHERE ${ownerScope} AND state IN ('queued','running')`,
        )
        .run(scanId, subject, GITHUB_SCAN_SCOPE);

      if (changed.changes !== 1) {
        throw new Error('Cancel state mismatch');
      }

      this.db
        .prepare(
          `UPDATE outbox SET delivered_at=CURRENT_TIMESTAMP,lease_until=NULL,lease_token=NULL
        WHERE scan_id=? AND delivered_at IS NULL`,
        )
        .run(scanId);
      this.event(scanId, 'cancelled');

      return 'cancelled';
    });
  }

  // A worker may keep running after its lease expires. Only its current, live attempt
  // may continue; cancellation and a replacement claim both revoke that authority.
  attemptActive(scanId: string, attempts: number, leaseToken: string | undefined): boolean {
    return this.liveLease(scanId, attempts, leaseToken);
  }

  configAttemptContext(scanId: string, attempts: number): { subject: string; job: Job } | undefined {
    const row = runningAttempt(this.db, scanId, attempts);

    if (!row) {
      return undefined;
    }

    const { subject, ...job } = row;
    const cvePolicy = this.cvePolicy(scanId);
    const executionProfile = this.executionProfile(scanId);

    return {
      subject,
      job: { ...job, ...(executionProfile ? { executionProfile } : {}), ...(cvePolicy ? { cvePolicy } : {}) },
    };
  }

  private imageReports(scanId: string, subject: string): ImageReportReader {
    return new ImageReportReader(this.db, scanId, subject);
  }

  configResult(scanId: string, subject: string): ImageConfigResult | undefined {
    return this.imageReports(scanId, subject).config();
  }

  setGitHubScanStage(job: Job, stage: GitHubScanStage): boolean {
    if (job.scope !== GITHUB_SCAN_SCOPE) {
      return false;
    }

    if (!GITHUB_SCAN_STAGES.includes(stage)) {
      throw new TypeError('Invalid GitHub scan stage');
    }

    return this.immediate(() => {
      if (!this.checkpointActive(job)) {
        return false;
      }

      this.event(job.scanId, `github:${stage}`);

      return true;
    });
  }

  finishGitHubScan(job: Job, outcome: GitHubScanOutcome): boolean {
    if (job.scope !== GITHUB_SCAN_SCOPE) {
      return false;
    }

    return this.immediate(() => {
      if (!this.checkpointActive(job)) {
        return false;
      }

      const { scanId, terminal } = saveGitHubOutcome(this.db, job, outcome);
      this.event(scanId, terminal);

      return true;
    });
  }

  finish(
    scanId: string,
    attempts: number,
    state: 'failed',
    errorCode: FailureCode = 'SCAN_FAILED',
    leaseToken: string | undefined,
  ): boolean {
    return this.immediate(() => {
      this.cvePolicy(scanId);

      if (!this.liveLease(scanId, attempts, leaseToken)) {
        return false;
      }

      const result = markAttemptDelivered(this.db, scanId, attempts);

      if (result.changes) {
        const stateChange = this.db
          .prepare(
            "UPDATE scans SET state = ?, terminal_at = CURRENT_TIMESTAMP WHERE id = ? AND state = 'running'",
          )
          .run(state, scanId);

        if (stateChange.changes !== 1) {
          throw new Error('Scan failure contract mismatch');
        }

        const job = this.db.prepare('SELECT checks, scope FROM scans WHERE id = ?').get(scanId) as {
          checks: string;
          scope: string;
        };

        if (job.scope !== 'image') {
          throw new Error('Scan failure contract mismatch');
        }

        saveSingleFailure(this.db, scanId, job.checks, errorCode);
        this.event(scanId, state);
      }

      return result.changes === 1;
    });
  }

  finishWithResult(
    scanId: string,
    attempts: number,
    findings: SecretFinding[],
    scannerVersion: string,
    leaseToken: string | undefined,
  ): boolean {
    if (
      !Array.isArray(findings) ||
      findings.length > MAX_FINDINGS ||
      scannerVersion !== '0.69.3' ||
      findings.some(
        (f) =>
          !/^secret-\d+-\d+$/.test(f.findingId) ||
          !/^[A-Za-z0-9._-]{1,80}$/.test(f.ruleId) ||
          !/^result-\d+-secret-\d+$/.test(f.evidenceRef) ||
          (f.line !== null && (!Number.isSafeInteger(f.line) || f.line < 0)),
      )
    ) {
      throw new TypeError('Invalid result');
    }

    return this.finishSingleCheck(scanId, attempts, leaseToken, {
      check: 'secret',
      outcome: 'checked',
      findings,
      scannerVersion,
    });
  }

  finishWithSbom(
    scanId: string,
    attempts: number,
    sbom: ImageSbom,
    scannerVersion: string,
    leaseToken: string | undefined,
  ): boolean {
    validateSbomHeader(sbom);

    if (scannerVersion !== '0.69.3') {
      throw new TypeError('Invalid SBOM');
    }

    validateSbomComponents(sbom.components);

    return this.finishSingleCheck(scanId, attempts, leaseToken, {
      check: 'sbom',
      outcome: 'checked',
      sbom,
      scannerVersion,
    });
  }

  // Archive-only normalized output; a public receipt never grants an nginx execution profile.
  finishArchive(
    scanId: string,
    attempts: number,
    report: ArchiveScanReport,
    config: ImageConfigResult | undefined,
    leaseToken: string | undefined,
  ): boolean {
    const context = config ? this.configAttemptContext(scanId, attempts) : undefined;

    if (config && !context) {
      return false;
    }

    const safeConfig = config
      ? validateConfigReport(
          config,
          context!.job,
          canonicalChecks(context!.job.checks)?.includes('config') === true,
        )
      : undefined;
    const policy = this.cvePolicy(scanId) ?? LEGACY_DB_POLICY;
    const { requested, checked } = validateStoredArchive(report, policy);
    // Optional report metadata is dropped deterministically before the fenced transaction.
    const precommitLimit =
      policy === CURRENT_DB_POLICY ? MAX_ARCHIVE_REPORT_BYTES - 512 : MAX_ARCHIVE_REPORT_BYTES;
    const prepared = fitArchiveAdvisories(report, precommitLimit);

    if (prepared.bytes > precommitLimit) {
      throw new TypeError('Invalid archive result size');
    }

    report = prepared.report;

    return this.immediate(() => {
      const evaluatedAt = this.liveAttemptTime(scanId, attempts, leaseToken);

      if (evaluatedAt === undefined) {
        return false;
      }

      const row = this.db
        .prepare<[string, number], ScanTargetRow & { subject: string }>(
          `SELECT s.subject,s.registry,s.repository,s.digest,s.platform,s.checks,s.scope
        FROM scans s JOIN outbox o ON o.scan_id=s.id WHERE s.id=? AND s.state='running'
        AND o.attempts=? AND o.delivered_at IS NULL AND o.lease_until IS NOT NULL`,
        )
        .get(scanId, attempts);

      if (!row) {
        return false;
      }

      const binding = this.executionProfile(scanId);
      this.validateArchiveJob(row, report, binding);

      if (
        JSON.stringify(canonicalChecks(row.checks)?.filter((check) => check !== 'config')) !==
          JSON.stringify(requested) ||
        (canonicalChecks(row.checks)?.includes('config') && !safeConfig) ||
        (safeConfig && !isDeepStrictEqual(context, this.configAttemptContext(scanId, attempts)))
      ) {
        throw new TypeError('Archive job mismatch');
      }

      if (
        binding &&
        (!validLocalBinding(binding) ||
          !localChecksAllowed(requested) ||
          !localReceiptMatches(report.receipt, report.scannerVersion))
      ) {
        throw new TypeError('Execution receipt mismatch');
      }

      if (this.cvePolicy(scanId) !== (requested.includes('vuln') ? policy : undefined)) {
        throw new DbPolicyContractError();
      }

      // Use the one clock capture from the current attempt/lease fence.
      report = finalizeArchiveReport(report, policy, evaluatedAt, 'final');
      this.assertArchiveCheckpointConsistency(scanId, report, safeConfig, policy, evaluatedAt);
      const checkedCount =
        checked.length -
        (checked.some((item) => item.check === 'vuln') && report.vuln?.outcome === 'failed' ? 1 : 0);
      const body = JSON.stringify(report);

      if (Buffer.byteLength(body) > MAX_ARCHIVE_REPORT_BYTES) {
        throw new TypeError('Invalid archive result size');
      }

      const changed = this.db
        .prepare(
          `UPDATE outbox SET delivered_at=CURRENT_TIMESTAMP,lease_until=NULL,lease_token=NULL
        WHERE scan_id=? AND attempts=? AND delivered_at IS NULL`,
        )
        .run(scanId, attempts);

      if (changed.changes !== 1) {
        throw new Error('Archive attempt mismatch');
      }

      this.db
        .prepare('INSERT INTO scan_archive_results(scan_id,attempt,report) VALUES (?,?,?)')
        .run(scanId, attempts, body);

      if (safeConfig) {
        saveConfig(this.db, scanId, attempts, safeConfig);
      }

      const selectedConfig = canonicalChecks(row.checks)?.includes('config') === true;
      const count = checkedCount + (selectedConfig && safeConfig?.config.outcome === 'checked' ? 1 : 0);
      const terminal =
        count === requested.length + (selectedConfig ? 1 : 0) ? 'completed' : count ? 'partial' : 'failed';
      this.db
        .prepare(`UPDATE scans SET state=?,terminal_at=CURRENT_TIMESTAMP WHERE id=? AND state='running'`)
        .run(terminal, scanId);
      this.event(scanId, terminal);

      return true;
    });
  }

  // Required independent authority: payload absence never identifies a legacy scan.
  cvePolicy(scanId: string): CveDbPolicy | undefined {
    const scan = this.db.prepare('SELECT checks FROM scans WHERE id=?').get(scanId) as
      | { checks: string }
      | undefined;

    if (!scan) {
      throw new DbPolicyContractError();
    }

    const row = this.db
      .prepare(
        'SELECT policy,result_contract_version AS resultContractVersion FROM scan_cve_policy WHERE scan_id=?',
      )
      .get(scanId);

    if (!canonicalChecks(scan.checks)?.includes('vuln')) {
      if (row) {
        throw new DbPolicyContractError();
      }

      return undefined;
    }

    return validatePolicyBinding(row).policy;
  }

  executionProfile(scanId: string): LocalExecutionBinding | undefined {
    const row = this.db.prepare('SELECT binding FROM scan_execution_profiles WHERE scan_id=?').get(scanId) as
      | { binding: string }
      | undefined;

    if (!row) {
      return undefined;
    }

    const value: unknown = JSON.parse(row.binding);

    if (!validLocalBinding(value)) {
      throw new TypeError('Invalid stored execution binding');
    }

    return value;
  }

  archiveResult(scanId: string, subject: string): ArchiveScanReport | undefined {
    if (!this.snapshot(scanId, subject)) {
      return undefined;
    }

    const stored = this.imageReports(scanId, subject).archiveEnvelope();

    if (!stored) {
      return undefined;
    }

    const { row, report } = stored;
    const { requested } = validateStoredArchive(report, this.cvePolicy(scanId) ?? LEGACY_DB_POLICY);
    const binding = this.executionProfile(scanId);
    this.validateArchiveJob(row, report, binding);

    if (
      binding &&
      !localChecksAllowed(canonicalChecks(row.checks)?.filter((check) => check !== 'config') ?? [])
    ) {
      throw new TypeError('Execution receipt mismatch');
    }

    if (
      IMAGE_IDENTITY_KEYS.some((key) => report.receipt[key] !== row[key]) ||
      (row.state === 'cancelled'
        ? requested.length === 0 || requested.some((check) => !canonicalChecks(row.checks)?.includes(check))
        : JSON.stringify(requested) !==
          JSON.stringify(canonicalChecks(row.checks)?.filter((check) => check !== 'config')))
    ) {
      throw new TypeError('Invalid stored archive binding');
    }

    return report;
  }

  finishCombined(
    scanId: string,
    attempts: number,
    outcomes: CombinedOutcome[],
    config: ImageConfigResult | undefined,
    leaseToken: string | undefined,
  ): boolean {
    const policy = this.cvePolicy(scanId) ?? LEGACY_DB_POLICY;

    if (outcomes.length || !config) {
      validateCombined(outcomes, undefined, policy);
    }

    for (const item of outcomes) {
      if (
        item.check === 'vuln' &&
        item.outcome === 'checked' &&
        item.dbEvidence &&
        Buffer.byteLength(JSON.stringify(item.dbEvidence)) > 7680
      ) {
        throw new DbPolicyContractError();
      }
    }
    const context = config ? this.configAttemptContext(scanId, attempts) : undefined;

    if (config && !context) {
      return false;
    }

    const safeConfig = config
      ? validateConfigReport(
          config,
          context!.job,
          canonicalChecks(context!.job.checks)?.includes('config') === true,
        )
      : undefined;

    return this.immediate(() => {
      const evaluatedAt = this.liveAttemptTime(scanId, attempts, leaseToken);

      if (evaluatedAt === undefined) {
        return false;
      }

      const row = this.db
        .prepare<[string, number], ScanTargetRow>(
          `SELECT s.registry,s.repository,s.digest,s.platform,s.checks,s.scope
        FROM scans s JOIN outbox o ON o.scan_id = s.id
        WHERE s.id = ? AND s.state = 'running' AND o.attempts = ? AND o.delivered_at IS NULL
          ${safeConfig ? 'AND o.lease_until IS NOT NULL' : ''}`,
        )
        .get(scanId, attempts);

      if (!row) {
        return false;
      }

      const requested = canonicalChecks(row.checks);

      if (
        !requested ||
        row.scope !== 'image' ||
        row.platform !== 'linux/amd64' ||
        !(
          admittedConfigTarget(row) ||
          (safeConfig && this.publicConfigTarget({ ...row, executionProfile: this.executionProfile(scanId) }))
        ) ||
        (row.repository !== 'library/alpine' && outcomes.some((item) => item.outcome === 'checked')) ||
        !/^sha256:[a-f0-9]{64}$/.test(row.digest) ||
        JSON.stringify(outcomes.map((item) => item.check)) !==
          JSON.stringify(requested.filter((check) => check !== 'config')) ||
        (requested.includes('config') && !safeConfig) ||
        (safeConfig && !isDeepStrictEqual(context, this.configAttemptContext(scanId, attempts)))
      ) {
        throw new Error('Scan combined contract mismatch');
      }

      if (this.cvePolicy(scanId) !== (requested.includes('vuln') ? policy : undefined)) {
        throw new DbPolicyContractError();
      }

      outcomes = outcomes.map((item) => {
        if (policy !== CURRENT_DB_POLICY || item.check !== 'vuln' || item.outcome !== 'checked') {
          return item;
        }

        return finalizeVulnResult(item, evaluatedAt);
      });
      const image = `${row.registry}/${row.repository}@${row.digest}`;
      for (const item of outcomes) {
        if (
          (item.outcome === 'checked' &&
            item.check === 'sbom' &&
            (item.sbom.image !== image || item.sbom.platform !== row.platform)) ||
          (item.outcome === 'checked' && item.check === 'vuln' && item.image !== image)
        ) {
          throw new Error('Scan combined image mismatch');
        }
      }
      const delivered = markAttemptDelivered(this.db, scanId, attempts);

      if (delivered.changes !== 1) {
        throw new Error('Scan combined attempt mismatch');
      }

      saveCombined(this.db, scanId, attempts, outcomes, row.platform, policy);

      if (safeConfig) {
        saveConfig(this.db, scanId, attempts, safeConfig);
      }

      const checked =
        outcomes.filter((item) => item.outcome === 'checked').length +
        (requested.includes('config') && safeConfig?.config.outcome === 'checked' ? 1 : 0);
      const terminal = checked === requested.length ? 'completed' : checked === 0 ? 'failed' : 'partial';
      const changed = this.db
        .prepare(
          `UPDATE scans SET state = ?, terminal_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'running' AND checks = ? AND scope = 'image'`,
        )
        .run(terminal, scanId, row.checks);

      if (changed.changes !== 1) {
        throw new Error('Scan combined contract mismatch');
      }

      this.event(scanId, terminal);

      return true;
    });
  }

  // The image is supplied by the pinned worker job, not reconstructed from untrusted findings.
  finishWithVuln(
    scanId: string,
    attempts: number,
    image: string,
    findings: VulnFinding[],
    scannerVersion: string,
    leaseToken: string | undefined,
  ): boolean {
    if (this.cvePolicy(scanId) !== LEGACY_DB_POLICY) {
      throw new DbPolicyContractError();
    }

    if (scannerVersion !== '0.69.3') {
      throw new TypeError('Invalid vulnerability result');
    }

    const item = { check: 'vuln', outcome: 'checked', image, findings, scannerVersion } as const;
    validateCombined([item]);

    return this.finishSingleCheck(scanId, attempts, leaseToken, item);
  }

  private finishSingleCheck(
    scanId: string,
    attempts: number,
    leaseToken: string | undefined,
    item: CheckedPayload,
  ): boolean {
    return this.immediate(() => {
      // Recheck the independently stored policy after acquiring the write lock.
      if (item.check === 'vuln' && this.cvePolicy(scanId) !== LEGACY_DB_POLICY) {
        throw new DbPolicyContractError();
      }

      if (!this.liveLease(scanId, attempts, leaseToken)) {
        return false;
      }

      const delivered = markAttemptDelivered(this.db, scanId, attempts);

      if (!delivered.changes) {
        return false;
      }

      this.publishSingleCheck(scanId, item);
      this.event(scanId, 'completed');

      return true;
    });
  }

  private publishSingleCheck(scanId: string, item: CheckedPayload): void {
    // The secret update itself matches the target. SBOM and CVE also have a
    // pinned image in the payload, which must agree before the first insert.
    if (item.check === 'secret') {
      const state = saveSingleSecret(this.db, scanId, item);

      if (state.changes !== 1) {
        throw new Error('Scan result contract mismatch');
      }

      return;
    }

    const row = deliveredScanTarget(this.db, scanId);
    const mismatch =
      item.check === 'sbom' ? 'Scan SBOM contract mismatch' : 'Scan vulnerability contract mismatch';

    if (
      row.checks !== (item.check === 'sbom' ? '["sbom"]' : '["vuln"]') ||
      row.scope !== 'image' ||
      row.platform !== (item.check === 'sbom' ? item.sbom.platform : 'linux/amd64') ||
      `${row.registry}/${row.repository}@${row.digest}` !==
        (item.check === 'sbom' ? item.sbom.image : item.image)
    ) {
      throw new Error(mismatch);
    }

    const state =
      item.check === 'sbom'
        ? saveSingleSbom(this.db, scanId, item)
        : saveSingleVuln(this.db, scanId, row.platform, item);

    if (state.changes !== 1) {
      throw new Error(mismatch);
    }
  }

  vuln(scanId: string, subject: string, cursor = 0, limit = 50): VulnPage | undefined {
    validateResultPage(cursor, limit);
    const dataset = this.vulnDataset(scanId, subject);

    if (!dataset) {
      return undefined;
    }

    if (dataset.outcome === 'failed') {
      return { ...dataset, nextCursor: null };
    }

    const findings = dataset.findings.slice(cursor, cursor + limit);

    return {
      ...dataset,
      findings,
      nextCursor: nextResultCursor(cursor, findings.length, dataset.findingCount),
    };
  }

  private findingReviewRow(scanId: string, findingId: string, subject: string) {
    if (!this.supportsFindingReviews) {
      throw new FindingReviewError('unavailable');
    }

    if (!validReviewIds(scanId, findingId)) {
      throw new FindingReviewError('not_found');
    }

    const pinned = this.db
      .prepare(
        `SELECT registry, repository, digest, platform FROM scans
      WHERE id = ? AND subject = ? AND scope <> ? AND state = 'completed'`,
      )
      .get(scanId, subject, GITHUB_SCAN_SCOPE) as ReviewPinned | undefined;

    if (!pinned) {
      throw new FindingReviewError('not_found');
    }

    const archive = this.archiveResult(scanId, subject);
    const source = findingReviewBasis(
      scanId,
      pinned,
      archive?.vuln ? { archive } : { dataset: this.loadVulnDataset(scanId, subject) },
    );
    const finding = source?.findings.find((row) => row.findingId === findingId);

    if (!source || !finding || !isReviewableFinding(scanId, finding)) {
      throw new FindingReviewError('not_found');
    }

    return { basis: source.basis, finding };
  }

  private findingReviewTarget(scanId: string, findingId: string, subject: string): ReviewTarget {
    const { basis, finding } = this.findingReviewRow(scanId, findingId, subject);

    return reviewTarget(basis, finding);
  }

  checkFindingReviewAccess(scanId: string, findingId: string, subject: string): void {
    this.readReportSnapshot(() => {
      this.findingReviewRow(scanId, findingId, subject);
    });
  }

  findingReview(scanId: string, findingId: string, subject: string): FindingReview {
    return this.readReportSnapshot(() =>
      readFindingReview(this.db, this.findingReviewTarget(scanId, findingId, subject), this.clock()),
    );
  }

  appendFindingReview(scanId: string, findingId: string, subject: string, body: unknown): FindingReview {
    return this.immediate(() =>
      appendFindingReview(
        this.db,
        this.findingReviewTarget(scanId, findingId, subject),
        subject,
        body,
        this.clock(),
      ),
    );
  }

  // DEFERRED read snapshots never acquire an IMMEDIATE writer transaction.
  readReportSnapshot<T>(read: () => T): T {
    return this.db.transaction(read).deferred();
  }

  vulnDataset(scanId: string, subject: string): VulnDataset | undefined {
    return this.readReportSnapshot(() => this.loadVulnDataset(scanId, subject));
  }

  private loadVulnDataset(scanId: string, subject: string): VulnDataset | undefined {
    if (!this.snapshot(scanId, subject)) {
      return undefined;
    }

    const reports = this.imageReports(scanId, subject);
    const row = reports.vulnResult();

    if (!row) {
      return undefined;
    }

    // The policy is required even on a failed result, but only after the owner lookup.
    const policy = this.cvePolicy(scanId);

    if (row.outcome === 'failed') {
      return { coverage: 'image', outcome: 'failed', errorCode: row.errorCode, findings: [] };
    }

    // Validate the complete bounded durable dataset before projecting a page.
    const findings = reports.vulnFindings().map(decodeVulnFinding);

    if (
      row.platform !== 'linux/amd64' ||
      row.scannerVersion !== '0.69.3' ||
      row.findingCount !== findings.length
    ) {
      throw new TypeError('Invalid stored vulnerability result');
    }

    const dbEvidence = vulnEvidence(reports, policy);

    if (dbEvidence && row.checkedAt !== new Date(dbEvidence.checkedAt).toISOString()) {
      throw new DbPolicyContractError();
    }

    validateCombined(
      [
        {
          check: 'vuln',
          outcome: 'checked',
          image: row.image,
          scannerVersion: row.scannerVersion,
          findings,
          ...(dbEvidence ? { dbEvidence } : {}),
        },
      ],
      undefined,
      policy,
    );

    return {
      image: row.image,
      platform: row.platform,
      findingCount: row.findingCount,
      coverage: 'image',
      outcome: 'checked',
      scannerVersion: row.scannerVersion,
      checkedAt: row.checkedAt,
      findings,
      ...(dbEvidence ? { dbEvidence } : {}),
    };
  }

  sbom(scanId: string, subject: string, cursor = 0, limit = 50): SbomPage | undefined {
    validateResultPage(cursor, limit);

    return this.imageReports(scanId, subject).sbomPage(cursor, limit);
  }

  sbomDataset(scanId: string, subject: string): ReturnType<ScanLedger['sbom']> {
    return this.readReportSnapshot(() => {
      const report = this.sbom(scanId, subject, 0, 1);

      if (!report || report.outcome !== 'checked') {
        return report;
      }

      const components = this.imageReports(scanId, subject).sbomComponents();

      if (
        components.length !== report.componentCount ||
        report.coverage !== 'image' ||
        report.scannerVersion !== '0.69.3'
      ) {
        throw new TypeError('Invalid stored SBOM result');
      }

      validateCombined([
        {
          check: 'sbom',
          outcome: 'checked',
          scannerVersion: report.scannerVersion,
          sbom: { image: report.image, platform: report.platform, os: report.os, components },
        },
      ]);

      return { ...report, components, nextCursor: null };
    });
  }

  secretDataset(
    scanId: string,
    subject: string,
  ):
    | {
        findings: SecretFinding[];
        coverage: NonNullable<ReturnType<ScanLedger['result']>>;
      }
    | undefined {
    return this.readReportSnapshot(() => {
      const coverage = this.result(scanId, subject);

      if (!coverage) {
        return undefined;
      }

      if (coverage.outcome !== 'checked') {
        return { findings: [], coverage };
      }

      const findings = this.imageReports(scanId, subject).secretFindings();

      if (
        findings.length !== coverage.findingCount ||
        coverage.check !== 'secret' ||
        coverage.coverage !== 'image' ||
        coverage.scannerVersion !== '0.69.3' ||
        coverage.errorCode !== null
      ) {
        throw new TypeError('Invalid stored secret result');
      }

      validateCombined([
        { check: 'secret', outcome: 'checked', scannerVersion: coverage.scannerVersion, findings },
      ]);

      return { findings, coverage };
    });
  }

  result(scanId: string, subject: string): SecretCoverage | undefined {
    return this.imageReports(scanId, subject).secretCoverage();
  }

  findings(
    scanId: string,
    subject: string,
    cursor = 0,
    limit = 50,
  ): { findings: SecretFinding[]; nextCursor: number | null } | undefined {
    validateResultPage(cursor, limit);

    if (!this.state(scanId, subject)) {
      return undefined;
    }

    return this.imageReports(scanId, subject).secretPage(cursor, limit);
  }

  audit(
    subject: string,
    target: 'alpine' | 'unknown',
    scope: 'image' | 'unknown',
    decision: 'accepted' | 'rejected',
    reason: 'CREATED' | 'INVALID_REQUEST' | 'UNSUPPORTED' | 'CAPACITY' | 'EGRESS' | 'UNAUTHORIZED',
    scanId: string | null = null,
  ): void {
    if (!/^[A-Za-z0-9:_-]{1,128}$/.test(subject) || (scanId !== null && !/^[a-f0-9-]{36}$/.test(scanId))) {
      throw new TypeError('Invalid audit');
    }

    const write = () => {
      this.db
        .prepare(
          `DELETE FROM scan_audit WHERE id IN
        (SELECT id FROM scan_audit ORDER BY id DESC LIMIT -1 OFFSET 9999)`,
        )
        .run();
      this.db
        .prepare(`INSERT INTO scan_audit(subject,target,scope,decision,reason,scan_id) VALUES (?,?,?,?,?,?)`)
        .run(subject, target, scope, decision, reason, scanId);
    };

    if (this.db.inTransaction) {
      write();
    } else {
      this.immediate(write);
    }
  }

  private event(scanId: string, state: string): void {
    this.db.prepare('INSERT INTO scan_events(scan_id,state) VALUES (?,?)').run(scanId, state);
  }

  events(
    scanId: string,
    subject: string,
    after: number | null,
  ): Array<{ id: number; state: string }> | undefined {
    if (!this.state(scanId, subject)) {
      return undefined;
    }

    if (after !== null && (!Number.isSafeInteger(after) || after < 0)) {
      throw new TypeError('Invalid event ID');
    }

    const rows = this.db
      .prepare(
        `SELECT e.seq AS id,e.state FROM scan_events e JOIN scans s ON s.id=e.scan_id
      WHERE s.id=? AND s.subject=? AND s.scope<>? AND e.seq>? ORDER BY e.seq LIMIT 100`,
      )
      .all(scanId, subject, GITHUB_SCAN_SCOPE, after ?? 0) as Array<{ id: number; state: string }>;

    // Last-Event-ID is exclusive. An exhausted stream stays empty: clients fetch GET status
    // for a snapshot instead of receiving the same terminal event again.
    return rows;
  }

  retry(scanId: string, attempts: number, nextRunAt: number, leaseToken: string | undefined): boolean {
    return this.immediate(() => {
      if (!this.liveLease(scanId, attempts, leaseToken)) {
        return false;
      }

      return rescheduleAttempt(this.db, scanId, attempts, nextRunAt);
    });
  }

  requestedCheck(scanId: string, subject: string): 'secret' | 'sbom' | null {
    const row = this.imageReports(scanId, subject).requestedChecks();

    return row?.checks === '["secret"]' ? 'secret' : row?.checks === '["sbom"]' ? 'sbom' : null;
  }

  requestedChecks(scanId: string, subject: string): readonly ScanCheck[] {
    const row = this.imageReports(scanId, subject).requestedChecks();

    if (row) {
      this.cvePolicy(scanId);
    }

    return row ? (canonicalChecks(row.checks) ?? []) : [];
  }

  readStatusSnapshot<T>(
    scanId: string,
    subject: string,
    read: (source: ScanStatusSnapshot) => T,
  ): T | undefined {
    return this.readReportSnapshot(() => {
      const scan = this.snapshot(scanId, subject);

      if (!scan) {
        return undefined;
      }

      const checks = this.requestedChecks(scanId, subject);
      // Share the validated archive (or a missing row) within this status read.
      let archiveRead: { report: ArchiveScanReport | undefined } | undefined;
      const readArchive = () => {
        archiveRead ??= { report: this.archiveResult(scanId, subject) };

        return archiveRead.report;
      };
      const progress = this.progressSnapshot(scanId, subject, scan.state, checks, readArchive);
      const config = this.configResult(scanId, subject);
      const createdAt = this.imageReports(scanId, subject).creationTime();

      return read({ scan, createdAt, checks, progress, config, archive: readArchive() });
    });
  }

  /** Metadata only: never publish checkpoint reports or acquire a writer lock on GET. */
  progress(scanId: string, subject: string): ScanProgress | undefined {
    return this.readReportSnapshot(() => {
      // Deny foreign/missing IDs before touching checkpoints or their payloads.
      const scan = this.snapshot(scanId, subject);

      if (!scan) {
        return undefined;
      }

      return this.progressSnapshot(scanId, subject, scan.state, this.requestedChecks(scanId, subject), () =>
        this.archiveResult(scanId, subject),
      );
    });
  }

  private progressSnapshot(
    scanId: string,
    subject: string,
    state: string,
    requestedChecks: readonly ScanCheck[],
    readArchive: () => ArchiveScanReport | undefined,
  ): ScanProgress | undefined {
    if (!requestedChecks.length) {
      return undefined;
    } // Legacy scans without a declared check set.

    const outcomes: ScanProgress['outcomes'] = Object.fromEntries(
      requestedChecks.map((check) => [check, null]),
    );
    const accept = (check: ScanCheck, outcome: unknown) => {
      if (
        !requestedChecks.includes(check) ||
        !['checked', 'failed', 'unsupported', 'skipped', 'not_authorized'].includes(outcome as string)
      ) {
        throw new TypeError('Invalid progress outcome');
      }

      outcomes[check] = outcome as ProgressOutcome;
    };

    if (state === 'running') {
      for (const row of this.checkpointRows(scanId)) {
        const { payload } = this.validatedCheckpoint(scanId, row);
        const outcome =
          row.kind === 'config'
            ? (payload as ImageConfigResult).config.outcome
            : row.kind === 'combined'
              ? (payload as CombinedOutcome).outcome
              : (payload as ArchiveScanReport)[row.check as ArchiveCheck]?.outcome;
        accept(row.check, outcome);
      }
    } else if (['completed', 'partial', 'failed', 'cancelled'].includes(state)) {
      // Terminal metadata comes from published results, never abandoned checkpoints.
      const archive = readArchive();
      for (const check of requestedChecks) {
        const outcome =
          check === 'config'
            ? this.configResult(scanId, subject)?.config.outcome
            : archive
              ? archive[check]?.outcome
              : check === 'secret'
                ? this.result(scanId, subject)?.outcome
                : check === 'sbom'
                  ? this.sbom(scanId, subject)?.outcome
                  : this.vuln(scanId, subject, 0, 1)?.outcome;

        if (outcome !== undefined) {
          accept(check, outcome);
        }
      }
    }

    const values = Object.values(outcomes);

    return {
      basis: 'durable-outcomes-v1',
      requestedChecks: [...requestedChecks],
      outcomes,
      resolvedChecks: values.filter((value) => value !== null).length,
      checkedChecks: values.filter((value) => value === 'checked').length,
    };
  }

  /** Direct pinned identity lookup; ownership is part of the query, including queued/config-only scans. */
  pinnedTarget(scanId: string, subject: string): ScanIdentity | undefined {
    return this.imageReports(scanId, subject).pinnedTarget();
  }

  snapshot(scanId: string, subject: string): { state: string; digest: string; platform: string } | undefined {
    const [row] = this.orm
      .select({ state: scans.state, digest: scans.digest, platform: scans.platform })
      .from(scans)
      .where(and(eq(scans.id, scanId), eq(scans.subject, subject), ne(scans.scope, GITHUB_SCAN_SCOPE)))
      .all();

    if (row) {
      this.cvePolicy(scanId);
    }

    return row;
  }

  list(
    subject: string,
    cursor: string | undefined = undefined,
    limit = 50,
  ): {
    scans: Array<{
      scanId: string;
      state: string;
      digest: string;
      platform: string;
      targetLabel: string;
      imageTag?: string;
      createdAt?: string;
    }>;
    nextCursor: string | null;
  } {
    const { rows, nextCursor } = new ScanHistoryReader(this.db, subject).page('image', cursor, limit);
    for (const row of rows) {
      this.cvePolicy(row.scanId);
    }

    return { scans: rows.map(imageScanSummary), nextCursor };
  }

  listGitHubScans(
    subject: string,
    cursor?: string,
    limit = 50,
  ): { scans: GitHubScanSummary[]; nextCursor: string | null } {
    const { rows, nextCursor } = new ScanHistoryReader(this.db, subject).page('github', cursor, limit);

    return { scans: rows.map(githubScanSummary), nextCursor };
  }

  listScanHistory(
    subject: string,
    {
      source = 'all',
      state,
      q = '',
      cursor,
    }: {
      source?: 'all' | 'image' | 'github';
      state?: GitHubScanSummary['state'];
      q?: string;
      cursor?: string;
    } = {},
  ): ScanHistoryPage {
    const search = q.toLowerCase();

    return new ScanHistoryReader(this.db, subject).history({ source, state: state ?? null, search }, cursor);
  }

  readGitHubScan(scanId: string, subject: string): GitHubScan | undefined {
    return readOwnedGitHubScan(this.db, scanId, subject, () => this.clock());
  }

  state(scanId: string, subject: string): string | undefined {
    return this.snapshot(scanId, subject)?.state;
  }

  prune(days = 30): number {
    if (!Number.isInteger(days) || days < 1) {
      throw new TypeError('Invalid retention');
    }

    return this.immediate(() => pruneScanHistory(this.db, days));
  }

  close(): void {
    this.db.close();
  }
}

function validateResultPage(cursor: number, limit: number): void {
  if (
    !Number.isSafeInteger(cursor) ||
    cursor < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new TypeError('Invalid pagination');
  }
}

function decodeVulnFinding({ advisory, ...finding }: StoredVulnFinding): VulnFinding {
  if (
    Buffer.byteLength(finding.severitySources) > 1024 ||
    (advisory !== null && Buffer.byteLength(advisory) > 16_384)
  ) {
    throw new TypeError('Invalid stored vulnerability finding');
  }

  return {
    ...finding,
    severitySources: JSON.parse(finding.severitySources) as string[],
    ...(advisory === null ? {} : { advisory: JSON.parse(advisory) }),
  };
}

function vulnEvidence(
  reports: ImageReportReader,
  policy: CveDbPolicy | undefined,
): CveDbEvidence | undefined {
  // A legacy marker cannot erase surviving v2 evidence, even if its attempt link is corrupt.
  if (policy === LEGACY_DB_POLICY && reports.hasVulnEvidence()) {
    throw new DbPolicyContractError();
  }

  if (policy !== CURRENT_DB_POLICY) {
    return undefined;
  }

  const row = reports.deliveredVulnEvidence();

  if (!row || Buffer.byteLength(row.evidence) > 8192) {
    throw new DbPolicyContractError();
  }

  const evidence: unknown = JSON.parse(row.evidence);
  validateDbEvidence(evidence, CURRENT_DB_POLICY);

  return evidence;
}
