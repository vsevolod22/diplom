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
import { jsonBytes, plainObject, validateAdvisoryBudget } from '../worker/vuln-advisory.js';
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
import { admittedConfigTarget, CONFIG_LOAD_MS } from '../oci/pinned-image-config.js';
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
  parseGitHubScanOutcome,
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
  GITHUB_CHECKS,
  GITHUB_PLATFORM,
  GITHUB_REGISTRY,
  decodeGitHubScanOutcome,
  githubScanSummary,
  githubTerminalState,
  storedGitHubCommitUrl,
  storedGitHubScan,
  type GitHubScanRow,
} from './ledger-github.js';
import { configureLedgerConnection, initializeLedgerSchema } from './ledger-migrations.js';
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
  insertSbomComponents,
  insertSbomResult,
  insertSecretFindings,
  insertVulnFindings,
} from './ledger-image-writes.js';
import {
  hasRequestedTagsTable,
  imageScanSummary,
  ScanHistoryReader,
  type ScanHistoryPage,
} from './ledger-history.js';

export type { Job, PinnedTarget, VulnDataset };

export class IdempotencyConflict extends Error {}
export class AdmissionLimited extends Error {
  constructor(
    readonly retryAfterSeconds?: number,
    readonly reason: 'account-minute' | 'account-active' | 'github-active' | 'capacity' = 'capacity',
  ) {
    super();
  }
}
const SUBJECT_ACTIVE_LIMIT = 3;
const GLOBAL_ACTIVE_LIMIT = 30;
const SUBJECT_MINUTE_LIMIT = 6;
const GITHUB_SUBJECT_ACTIVE_LIMIT = 2;
const GITHUB_GLOBAL_ACTIVE_LIMIT = 20;
const MAX_SBOM_COMPONENTS = 1000;
const MAX_CHECKPOINT_IDENTITY_BYTES = 4096;
const MAX_CHECKPOINT_BODY_BYTES = 2_000_000;
const MAX_CONFIG_CHECKPOINT_BYTES = 16_384;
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
type CheckedPayload =
  | { check: 'secret'; outcome: 'checked'; findings: SecretFinding[]; scannerVersion: '0.69.3' }
  | { check: 'sbom'; outcome: 'checked'; sbom: ImageSbom; scannerVersion: '0.69.3' }
  | {
      check: 'vuln';
      outcome: 'checked';
      image: string;
      findings: VulnFinding[];
      scannerVersion: '0.69.3';
      dbEvidence?: CveDbEvidence;
    };
export type CombinedOutcome =
  | CheckedPayload
  | { check: ArchiveCheck; outcome: 'failed'; errorCode: FailureCode };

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

type CheckpointRow = {
  check: ScanCheck;
  kind: 'combined' | 'archive' | 'config';
  identity: string;
  body: string;
  hash: string;
  committedAt: number;
};

function checkpointHash(
  identity: string,
  check: ScanCheck,
  kind: CheckpointRow['kind'],
  committedAt: number,
  body: string,
) {
  return createHash('sha256')
    .update(JSON.stringify([identity, check, kind, committedAt, body]))
    .digest('hex');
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

type ClaimRow = ScanTargetRow & Pick<Job, 'scanId' | 'attempts'>;

export function parallelArchiveCandidate(row: ClaimRow): boolean {
  const checks = canonicalChecks(row.checks);

  return (
    row.scope === 'image' &&
    row.registry === 'registry-1.docker.io' &&
    row.platform === 'linux/amd64' &&
    /^sha256:[a-f0-9]{64}$/.test(row.digest) &&
    !!checks &&
    (row.repository !== 'library/alpine' || checks.includes('vuln'))
  );
}

// The caller checks the lease in its IMMEDIATE transaction and handles the affected row count.
function markAttemptDelivered(db: Database.Database, scanId: string, attempts: number): Database.RunResult {
  return db
    .prepare(
      `UPDATE outbox SET delivered_at = CURRENT_TIMESTAMP, lease_until = NULL, lease_token = NULL
        WHERE scan_id = ? AND attempts = ? AND delivered_at IS NULL
          AND EXISTS (SELECT 1 FROM scans WHERE id = ? AND state = 'running')`,
    )
    .run(scanId, attempts, scanId);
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
    if (
      (
        this.db
          .prepare(`SELECT count(*) AS n FROM scans WHERE subject = ? AND state IN ('queued','running')`)
          .get(subject) as { n: number }
      ).n >= SUBJECT_ACTIVE_LIMIT
    ) {
      throw new AdmissionLimited(undefined, 'account-active');
    }

    if (
      (
        this.db.prepare("SELECT count(*) AS n FROM scans WHERE state IN ('queued','running')").get() as {
          n: number;
        }
      ).n >= GLOBAL_ACTIVE_LIMIT
    ) {
      throw new AdmissionLimited();
    }
  }

  reserveAttempt(subject: string, now = Date.now()): void {
    if (!/^[A-Za-z0-9:_-]{1,128}$/.test(subject)) {
      throw new TypeError('Invalid subject');
    }

    this.immediate(() => this.chargeAttempt(subject, now));
  }

  private chargeAttempt(subject: string, now: number): void {
    const minute = Math.floor(now / 60000);
    const used =
      (
        this.db
          .prepare('SELECT count AS n FROM admission_windows WHERE subject = ? AND minute = ?')
          .get(subject, minute) as { n: number } | undefined
      )?.n ?? 0;

    if (used >= SUBJECT_MINUTE_LIMIT) {
      throw new AdmissionLimited(Math.ceil(((minute + 1) * 60_000 - now) / 1000), 'account-minute');
    }

    this.db
      .prepare(
        `INSERT INTO admission_windows (subject,minute,count) VALUES (?,?,1)
      ON CONFLICT(subject,minute) DO UPDATE SET count = count + 1`,
      )
      .run(subject, minute);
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
      const active = this.db
        .prepare(
          `SELECT count(*) AS total, count(*) FILTER (WHERE subject = ?) AS own
        FROM scans WHERE scope = ? AND state IN ('queued','running')`,
        )
        .get(subject, GITHUB_SCAN_SCOPE) as { total: number; own: number };

      if (active.own >= GITHUB_SUBJECT_ACTIVE_LIMIT) {
        throw new AdmissionLimited(undefined, 'github-active');
      }

      if (active.total >= GITHUB_GLOBAL_ACTIVE_LIMIT) {
        throw new AdmissionLimited();
      }

      this.chargeAttempt(subject, this.clock());

      const scanId = randomUUID();
      this.db
        .prepare(
          `INSERT INTO scans (id,subject,idempotency_key,registry,repository,digest,platform,state,checks,scope)
        VALUES (?,?,?,?,?,?,?,'queued',?,?)`,
        )
        .run(
          scanId,
          subject,
          key,
          GITHUB_REGISTRY,
          repository,
          target.commitSha,
          GITHUB_PLATFORM,
          GITHUB_CHECKS,
          GITHUB_SCAN_SCOPE,
        );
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
      const row = this.db
        .prepare(
          `SELECT s.id AS scanId, s.registry, s.repository, s.digest, s.platform, s.checks, s.scope, o.attempts
        FROM outbox o JOIN scans s ON s.id = o.scan_id
        WHERE s.state IN ('queued','running') AND o.delivered_at IS NULL
          AND o.next_run_at <= ? AND (o.lease_until IS NULL OR o.lease_until <= ?)
        ORDER BY s.created_at, s.id LIMIT 1`,
        )
        .get(now, now) as ClaimRow | undefined;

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
      const requested = canonicalChecks(row.checks);
      const archive =
        row.scope === 'image' &&
        (row.repository !== 'library/alpine' || (publicImagePolicy && requested?.includes('vuln')));
      // A replacement claim never inherits the previous attempt's partial coverage.
      this.db.prepare('DELETE FROM scan_checkpoints WHERE scan_id=?').run(row.scanId);
      this.db
        .prepare(
          'UPDATE outbox SET lease_until = ?, lease_token = ?, attempts = attempts + 1 WHERE scan_id = ?',
        )
        .run(
          now +
            (archive && archiveLeaseMs ? Math.max(leaseMs, archiveLeaseMs) : leaseMs) +
            (requested?.includes('config') ? CONFIG_LOAD_MS + 1000 : 0),
          leaseToken,
          row.scanId,
        );
      this.db.prepare("UPDATE scans SET state = 'running' WHERE id = ?").run(row.scanId);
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

    const row = this.db
      .prepare(
        `SELECT o.lease_until AS leaseUntil FROM outbox o JOIN scans s ON s.id=o.scan_id
      WHERE s.id=? AND s.state='running' AND o.attempts=? AND o.delivered_at IS NULL
      AND o.lease_token=? AND o.lease_until IS NOT NULL`,
      )
      .get(scanId, attempts, leaseToken) as { leaseUntil: number } | undefined;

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
        const reports = rows
          .filter((row) => row.kind === 'archive')
          .map((row) => JSON.parse(row.body) as ArchiveScanReport);
        const { report: part } = fitArchiveAdvisories(
          payload as ArchiveScanReport,
          MAX_ARCHIVE_REPORT_BYTES,
          (candidate) => jsonBytes(this.mergeArchiveCheckpoints([...reports, candidate], false)),
        );
        this.mergeArchiveCheckpoints([...reports, part]);
        payload = part;
      }

      this.validateCheckpoint(job, check, kind, payload);
      const identity = JSON.stringify({ subject: context.subject, job });
      const body = JSON.stringify(payload);
      const bodyLimit = kind === 'config' ? MAX_CONFIG_CHECKPOINT_BYTES : MAX_CHECKPOINT_BODY_BYTES;

      if (
        Buffer.byteLength(identity) > MAX_CHECKPOINT_IDENTITY_BYTES ||
        Buffer.byteLength(body) > bodyLimit
      ) {
        throw new TypeError('Checkpoint size exceeded');
      }

      const hash = checkpointHash(identity, check, kind, committedAt, body);
      this.db
        .prepare(
          `INSERT INTO scan_checkpoints(scan_id,attempt,lease_token,check_name,kind,identity,body,evidence_hash,committed_at)
        VALUES (?,?,?,?,?,?,?,?,?)`,
        )
        .run(job.scanId, job.attempts, job.leaseToken, check, kind, identity, body, hash, committedAt);

      return true;
    });
  }

  private checkpointRows(scanId: string): CheckpointRow[] {
    return this.db
      .prepare(
        `SELECT c.check_name AS 'check',c.kind,c.identity,c.body,c.evidence_hash AS hash,c.committed_at AS committedAt
      FROM scan_checkpoints c JOIN outbox o ON o.scan_id=c.scan_id
      WHERE c.scan_id=? AND c.attempt=o.attempts AND c.lease_token=o.lease_token AND o.lease_until IS NOT NULL
      AND o.delivered_at IS NULL ORDER BY c.check_name`,
      )
      .all(scanId) as CheckpointRow[];
  }

  private mergeArchiveCheckpoints(reports: ArchiveScanReport[], enforceSize = true): ArchiveScanReport {
    const report = { ...reports[0], metrics: { ...reports[0].metrics } };
    for (const part of reports.slice(1)) {
      if (!isDeepStrictEqual(report.receipt, part.receipt) || report.scannerVersion !== part.scannerVersion) {
        throw new TypeError('Mixed archive checkpoint identity');
      }

      for (const check of ARCHIVE_CHECKS) {
        if (part[check]) {
          Object.assign(report, { [check]: part[check] });
        }
      }
      for (const key of Object.keys(report.metrics) as Array<keyof typeof report.metrics>) {
        report.metrics[key] = Math.max(report.metrics[key], part.metrics[key]);
      }
    }
    // The single archive completion timestamp must remain the CVE evidence timestamp.
    report.checkedAt = (reports.find((part) => part.vuln) ?? reports[reports.length - 1]).checkedAt;

    if (enforceSize && jsonBytes(report) > MAX_ARCHIVE_REPORT_BYTES) {
      throw new TypeError('Checkpoint archive size exceeded');
    }

    return report;
  }

  private validatedCheckpoint(scanId: string, row: CheckpointRow): { job: Job; payload: unknown } {
    if (
      Buffer.byteLength(row.identity) > MAX_CHECKPOINT_IDENTITY_BYTES ||
      Buffer.byteLength(row.body) > MAX_CHECKPOINT_BODY_BYTES ||
      row.hash !== checkpointHash(row.identity, row.check, row.kind, row.committedAt, row.body)
    ) {
      throw new TypeError('Invalid stored checkpoint');
    }

    const identity: { subject: string; job: Job } = JSON.parse(row.identity);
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
        this.saveConfig(scanId, job.attempts, payload as ImageConfigResult);
        this.db
          .prepare("UPDATE scan_check_results SET checked_at=? WHERE scan_id=? AND check_name='config'")
          .run(new Date(row.committedAt).toISOString(), scanId);
      } else if (row.kind === 'combined') {
        this.saveCombined(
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
      const report = this.mergeArchiveCheckpoints(archives);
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
    const row = this.db
      .prepare(
        `SELECT s.subject,s.id AS scanId,s.registry,s.repository,s.digest,s.platform,s.checks,s.scope,o.attempts,o.lease_token AS leaseToken
      FROM scans s JOIN outbox o ON o.scan_id=s.id WHERE s.id=? AND s.state='running'
      AND o.attempts=? AND o.delivered_at IS NULL AND o.lease_until IS NOT NULL`,
      )
      .get(scanId, attempts) as (Job & { subject: string }) | undefined;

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

  private saveConfig(scanId: string, attempts: number, report: ImageConfigResult): void {
    this.db
      .prepare(
        `INSERT INTO scan_check_results(scan_id,check_name,attempt,outcome,checks_version,resource_policy_version,report)
      VALUES (?,'config',?,?,?,?,?)`,
      )
      .run(
        scanId,
        attempts,
        report.config.outcome,
        report.checksVersion,
        report.resourcePolicyVersion,
        JSON.stringify(report),
      );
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

      const { scanId, attempts, leaseToken } = job;
      const commitUrl = storedGitHubCommitUrl(job);
      const body = JSON.stringify(parseGitHubScanOutcome(outcome, commitUrl));
      // Validate the bytes that will be read back and derive state from that outcome.
      const terminal = githubTerminalState(decodeGitHubScanOutcome(body, commitUrl));

      const delivered = this.db
        .prepare(
          `UPDATE outbox SET delivered_at=CURRENT_TIMESTAMP,lease_until=NULL,lease_token=NULL
        WHERE scan_id=? AND attempts=? AND lease_token=? AND delivered_at IS NULL`,
        )
        .run(scanId, attempts, leaseToken);

      if (delivered.changes !== 1) {
        throw new Error('GitHub scan attempt mismatch');
      }

      this.db
        .prepare('INSERT INTO scan_archive_results(scan_id,attempt,report) VALUES (?,?,?)')
        .run(scanId, attempts, body);
      const changed = this.db
        .prepare(
          `UPDATE scans SET state=?,terminal_at=CURRENT_TIMESTAMP
        WHERE id=? AND state='running' AND scope=?`,
        )
        .run(terminal, scanId, GITHUB_SCAN_SCOPE);

      if (changed.changes !== 1) {
        throw new Error('GitHub scan state mismatch');
      }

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

        if (job.checks === '["sbom"]') {
          this.db
            .prepare(
              `INSERT INTO scan_sbom_results(scan_id,coverage,outcome,error_code)
            VALUES (?,'image','failed',?)`,
            )
            .run(scanId, errorCode);
        } else if (job.checks === '["secret"]') {
          this.saveFailure(scanId, errorCode);
        } else if (job.checks === '["vuln"]') {
          this.db
            .prepare(
              `INSERT INTO scan_vuln_results(scan_id,coverage,outcome,error_code)
            VALUES (?,'image','failed',?)`,
            )
            .run(scanId, errorCode);
        }

        // Legacy/unsupported checks have no verified per-check coverage. Record only
        // the terminal failure; never attribute it to a secret or SBOM check.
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

    return this.immediate(() => {
      if (!this.liveLease(scanId, attempts, leaseToken)) {
        return false;
      }

      const delivered = markAttemptDelivered(this.db, scanId, attempts);

      if (!delivered.changes) {
        return false;
      }

      this.db
        .prepare(
          `INSERT INTO scan_results (scan_id, check_name, finding_count, coverage, outcome, scanner_version)
        VALUES (?, 'secret', ?, 'image', 'checked', ?)`,
        )
        .run(scanId, findings.length, scannerVersion);
      const insert = this.db.prepare(
        'INSERT INTO scan_findings(scan_id,finding_id,rule_id,line,evidence_ref) VALUES (?,?,?,?,?)',
      );
      insertSecretFindings(insert, scanId, findings);
      const state = this.db
        .prepare(
          `UPDATE scans SET state = 'completed', terminal_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'running' AND checks = '["secret"]' AND scope = 'image'
                  AND registry = 'registry-1.docker.io' AND repository = 'library/alpine' AND platform = 'linux/amd64'`,
        )
        .run(scanId);

      if (state.changes !== 1) {
        throw new Error('Scan result contract mismatch');
      }

      this.event(scanId, 'completed');

      return true;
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

    return this.immediate(() => {
      if (!this.liveLease(scanId, attempts, leaseToken)) {
        return false;
      }

      const delivered = markAttemptDelivered(this.db, scanId, attempts);

      if (!delivered.changes) {
        return false;
      }

      const row = deliveredScanTarget(this.db, scanId);

      if (
        row.checks !== '["sbom"]' ||
        row.scope !== 'image' ||
        row.platform !== sbom.platform ||
        `${row.registry}/${row.repository}@${row.digest}` !== sbom.image
      ) {
        throw new Error('Scan SBOM contract mismatch');
      }

      const result = this.db.prepare(
        `INSERT INTO scan_sbom_results
        (scan_id,image,platform,os_name,os_version,component_count,coverage,outcome,scanner_version,checked_at)
        VALUES (?,?,?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
      );
      insertSbomResult(result, scanId, { sbom, scannerVersion });
      const insert = this.db.prepare(`INSERT INTO scan_sbom_components(scan_id,ordinal,ecosystem,name,version)
        VALUES (?,?,?,?,?)`);
      insertSbomComponents(insert, scanId, sbom.components);
      const state = this.db
        .prepare(
          `UPDATE scans SET state = 'completed', terminal_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'running' AND checks = '["sbom"]' AND scope = 'image'`,
        )
        .run(scanId);

      if (state.changes !== 1) {
        throw new Error('Scan SBOM contract mismatch');
      }

      this.event(scanId, 'completed');

      return true;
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
        this.saveConfig(scanId, attempts, safeConfig);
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

      this.saveCombined(scanId, attempts, outcomes, row.platform, policy);

      if (safeConfig) {
        this.saveConfig(scanId, attempts, safeConfig);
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

  private saveCombined(
    scanId: string,
    attempts: number,
    outcomes: CombinedOutcome[],
    platform: string,
    policy: CveDbPolicy,
    checkedAt?: number,
  ): void {
    for (const item of outcomes) {
      if (item.outcome === 'failed') {
        if (item.check === 'secret') {
          this.saveFailure(scanId, item.errorCode);
        } else if (item.check === 'sbom') {
          this.db
            .prepare(
              `INSERT INTO scan_sbom_results
            (scan_id,coverage,outcome,error_code) VALUES (?,'image','failed',?)`,
            )
            .run(scanId, item.errorCode);
        } else {
          this.db
            .prepare(
              `INSERT INTO scan_vuln_results
            (scan_id,coverage,outcome,error_code) VALUES (?,'image','failed',?)`,
            )
            .run(scanId, item.errorCode);
        }
      } else if (item.check === 'secret') {
        this.db
          .prepare(
            `INSERT INTO scan_results
            (scan_id,check_name,finding_count,coverage,outcome,scanner_version)
            VALUES (?,'secret',?,'image','checked',?)`,
          )
          .run(scanId, item.findings.length, item.scannerVersion);
        const insert = this.db.prepare(`INSERT INTO scan_findings
            (scan_id,finding_id,rule_id,line,evidence_ref) VALUES (?,?,?,?,?)`);
        insertSecretFindings(insert, scanId, item.findings);
      } else if (item.check === 'sbom') {
        const result = this.db.prepare(
          `INSERT INTO scan_sbom_results
            (scan_id,image,platform,os_name,os_version,component_count,coverage,outcome,scanner_version,checked_at)
            VALUES (?,?,?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
        );
        insertSbomResult(result, scanId, item);
        const insert = this.db.prepare(`INSERT INTO scan_sbom_components
            (scan_id,ordinal,ecosystem,name,version) VALUES (?,?,?,?,?)`);
        insertSbomComponents(insert, scanId, item.sbom.components);
      } else {
        this.db
          .prepare(
            `INSERT INTO scan_vuln_results
            (scan_id,image,platform,finding_count,coverage,outcome,scanner_version,checked_at)
            VALUES (?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
          )
          .run(scanId, item.image, platform, item.findings.length, item.scannerVersion);

        if (policy === CURRENT_DB_POLICY) {
          const evidence = item.dbEvidence!;
          const serialized = JSON.stringify(evidence);

          if (Buffer.byteLength(serialized) > 8192) {
            throw new DbPolicyContractError();
          }

          this.db
            .prepare('INSERT INTO scan_cve_evidence(scan_id,attempt,evidence) VALUES (?,?,?)')
            .run(scanId, attempts, serialized);
          this.db
            .prepare('UPDATE scan_vuln_results SET checked_at=? WHERE scan_id=?')
            .run(new Date(evidence.checkedAt).toISOString(), scanId);
        }

        const insert = this.db.prepare(`INSERT INTO scan_vuln_findings
            (scan_id,ordinal,finding_id,cve_id,ecosystem,package_name,installed_version,severity,severity_sources,provenance_ref,fixed_version,advisory)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
        insertVulnFindings(insert, scanId, item.findings);
      }
    }

    if (checkedAt !== undefined) {
      for (const item of outcomes) {
        if (item.outcome !== 'checked') {
          continue;
        }

        const date = new Date(checkedAt).toISOString();

        if (item.check === 'secret') {
          this.db.prepare('UPDATE scan_results SET created_at=? WHERE scan_id=?').run(date, scanId);
        }

        if (item.check === 'sbom') {
          this.db.prepare('UPDATE scan_sbom_results SET checked_at=? WHERE scan_id=?').run(date, scanId);
        }

        if (item.check === 'vuln' && policy !== CURRENT_DB_POLICY) {
          this.db.prepare('UPDATE scan_vuln_results SET checked_at=? WHERE scan_id=?').run(date, scanId);
        }
      }
    }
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

    validateCombined([{ check: 'vuln', outcome: 'checked', image, findings, scannerVersion }]);

    return this.immediate(() => {
      if (this.cvePolicy(scanId) !== LEGACY_DB_POLICY) {
        throw new DbPolicyContractError();
      }

      if (!this.liveLease(scanId, attempts, leaseToken)) {
        return false;
      }

      const delivered = markAttemptDelivered(this.db, scanId, attempts);

      if (!delivered.changes) {
        return false;
      }

      const row = deliveredScanTarget(this.db, scanId);

      if (
        row.checks !== '["vuln"]' ||
        row.scope !== 'image' ||
        row.platform !== 'linux/amd64' ||
        `${row.registry}/${row.repository}@${row.digest}` !== image
      ) {
        throw new Error('Scan vulnerability contract mismatch');
      }

      this.db
        .prepare(
          `INSERT INTO scan_vuln_results
        (scan_id,image,platform,finding_count,coverage,outcome,scanner_version,checked_at)
        VALUES (?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
        )
        .run(scanId, image, row.platform, findings.length, scannerVersion);
      const insert = this.db.prepare(`INSERT INTO scan_vuln_findings
        (scan_id,ordinal,finding_id,cve_id,ecosystem,package_name,installed_version,severity,severity_sources,provenance_ref,fixed_version,advisory)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      insertVulnFindings(insert, scanId, findings);
      const state = this.db
        .prepare(
          `UPDATE scans SET state = 'completed', terminal_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'running' AND checks = '["vuln"]' AND scope = 'image'`,
        )
        .run(scanId);

      if (state.changes !== 1) {
        throw new Error('Scan vulnerability contract mismatch');
      }

      this.event(scanId, 'completed');

      return true;
    });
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

  private saveFailure(scanId: string, code: string): void {
    if (!['SCAN_FAILED', 'SCAN_TIMEOUT', 'SCAN_UNAVAILABLE'].includes(code)) {
      throw new TypeError('Invalid failure code');
    }

    this.db
      .prepare(
        `INSERT INTO scan_results(scan_id,check_name,finding_count,coverage,outcome,error_code)
      VALUES (?,'secret',NULL,'image','failed',?)`,
      )
      .run(scanId, code);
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

      const result = this.db
        .prepare(
          `UPDATE outbox SET lease_until = NULL, lease_token = NULL, next_run_at = ?
        WHERE scan_id = ? AND attempts = ? AND delivered_at IS NULL
          AND EXISTS (SELECT 1 FROM scans WHERE id = ? AND state = 'running')`,
        )
        .run(nextRunAt, scanId, attempts, scanId);

      if (result.changes === 1) {
        this.db.prepare('DELETE FROM scan_checkpoints WHERE scan_id=?').run(scanId);
      }

      return result.changes === 1;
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
    const row = this.db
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
      .get(this.clock(), scanId, subject, GITHUB_SCAN_SCOPE);

    return row ? storedGitHubScan(row) : undefined;
  }

  state(scanId: string, subject: string): string | undefined {
    return this.snapshot(scanId, subject)?.state;
  }

  prune(days = 30): number {
    if (!Number.isInteger(days) || days < 1) {
      throw new TypeError('Invalid retention');
    }

    return this.immediate(() => {
      this.db
        .prepare('DELETE FROM admission_windows WHERE minute < ?')
        .run(Math.floor(Date.now() / 60000) - 1440);
      this.db.prepare(`DELETE FROM scan_audit WHERE created_at < datetime('now', ?)`).run(`-${days} days`);

      if (hasRequestedTagsTable(this.db)) {
        this.db
          .prepare(
            `DELETE FROM scan_requested_tags WHERE scan_id IN (SELECT id FROM scans WHERE terminal_at < datetime('now', ?))`,
          )
          .run(`-${days} days`);
      }

      for (const table of [
        'scan_checkpoints',
        'scan_cve_evidence',
        'scan_cve_policy',
        'scan_execution_profiles',
        'scan_check_results',
        'scan_archive_results',
        'scan_findings',
        'scan_sbom_components',
        'scan_sbom_results',
        'scan_vuln_findings',
        'scan_vuln_results',
        'scan_events',
      ]) {
        this.db
          .prepare(
            `DELETE FROM ${table} WHERE scan_id IN (SELECT id FROM scans WHERE terminal_at < datetime('now', ?))`,
          )
          .run(`-${days} days`);
      }
      this.db
        .prepare(
          `DELETE FROM scan_results WHERE scan_id IN (SELECT id FROM scans WHERE terminal_at < datetime('now', ?))`,
        )
        .run(`-${days} days`);
      this.db
        .prepare(
          `DELETE FROM outbox WHERE scan_id IN (SELECT id FROM scans WHERE terminal_at < datetime('now', ?))`,
        )
        .run(`-${days} days`);
      const result = this.db
        .prepare(`DELETE FROM scans WHERE terminal_at < datetime('now', ?)`)
        .run(`-${days} days`);

      return result.changes;
    });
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
