import { plainObject, validateAdvisoryBudget } from './vuln-advisory.js';
import {
  PUBLIC_IMAGE_RESOURCE_POLICY,
  publicReceiptLimits,
  isPublicReceipt,
} from '../oci/public-image-policy.js';
import {
  PUBLIC_ECOSYSTEMS,
  publicOs,
  publicPackageName,
  publicPackageVersion,
  publicVulnerabilityId,
  type PackageEcosystem,
} from './public-image-evidence.js';
import { PUBLIC_VULN_SOURCES } from './vuln-findings.js';
import { NGINX_ARCHIVE_TARGET } from '../oci/bounded-image-archive.js';
import { validArchiveBinding } from '../oci/archive-identity.js';
import { ARCHIVE_LIMITS as L } from '../oci/layer-tar-validator.js';
import { assertDbFreshness } from './vuln-db-bundle.js';
import {
  CURRENT_DB_POLICY,
  LEGACY_DB_POLICY,
  validateDbPolicyReceipt,
  type CveDbPolicy,
} from './cve-db-policy.mjs';
import type { ArchiveScanReport } from './archive-scan-worker.js';
import { isSbomDependencyGraph } from './sbom-dependency-graph.js';
import { isImageFailureDetail } from '../oci/image-failure.js';
const object = (value: unknown): value is Record<string, unknown> => plainObject(value);
// Validate the same fields that the ledger will serialize, with no hidden extras.
const exact = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  object(value) &&
  Reflect.ownKeys(value).length === keys.length &&
  keys.every((key) => Object.prototype.propertyIsEnumerable.call(value, key));
const invalid = (): never => {
  throw new TypeError('Invalid archive result');
};
const sbomKeys = ['image', 'platform', 'os', 'components'];
const secretFindingKeys = ['findingId', 'ruleId', 'line', 'evidenceRef'];
function boundedArray(value: unknown, maximum = 1000): value is unknown[] {
  return (
    Array.isArray(value) &&
    Object.getPrototypeOf(value) === Array.prototype &&
    value.length <= maximum &&
    Reflect.ownKeys(value).length === value.length + 1 &&
    Object.keys(value).length === value.length &&
    Object.keys(value).every(
      (key, index) => key === String(index) && 'value' in Object.getOwnPropertyDescriptor(value, key)!,
    )
  );
}

function rememberUnique(seen: Set<string>, key: string): void {
  if (seen.has(key)) {
    invalid();
  }

  seen.add(key);
}

function isPublicEcosystem(value: unknown): value is PackageEcosystem {
  const ecosystems: readonly unknown[] = PUBLIC_ECOSYSTEMS;

  return ecosystems.includes(value);
}

function validatePublicSbom(sbom: unknown, report: ArchiveScanReport): void {
  const hasGraph = object(sbom) && Object.hasOwn(sbom, 'dependencyGraph');
  const keys = hasGraph ? [...sbomKeys, 'dependencyGraph'] : sbomKeys;

  if (
    !exact(sbom, keys) ||
    Reflect.ownKeys(sbom).length !== keys.length ||
    sbom.image !== `${report.receipt.registry}/${report.receipt.repository}@${report.receipt.digest}` ||
    sbom.platform !== 'linux/amd64' ||
    !exact(sbom.os, ['name', 'version']) ||
    !publicOs({ Family: sbom.os.name, Name: sbom.os.version }) ||
    !boundedArray(sbom.components) ||
    !sbom.components.length ||
    (hasGraph && !isSbomDependencyGraph(sbom.dependencyGraph, sbom.components.length))
  ) {
    return invalid();
  }

  const seen = new Set<string>();
  for (const component of sbom.components) {
    if (
      !exact(component, ['ecosystem', 'name', 'version']) ||
      !isPublicEcosystem(component.ecosystem) ||
      !publicPackageName(component.name, component.ecosystem) ||
      !publicPackageVersion(component.version)
    ) {
      invalid();
    }

    rememberUnique(seen, JSON.stringify(component));
  }
}

function validateSecretFinding(finding: unknown): string {
  if (
    !exact(finding, secretFindingKeys) ||
    typeof finding.findingId !== 'string' ||
    !/^secret-[0-9]{1,4}-[0-9]{1,4}$/.test(finding.findingId) ||
    typeof finding.ruleId !== 'string' ||
    !/^rule-[a-f0-9]{16}$/.test(finding.ruleId) ||
    typeof finding.evidenceRef !== 'string' ||
    !/^result-[0-9]{1,4}-secret-[0-9]{1,4}$/.test(finding.evidenceRef) ||
    (finding.line !== null &&
      (!Number.isSafeInteger(finding.line) ||
        (finding.line as number) < 0 ||
        (finding.line as number) > 10_000_000))
  ) {
    return invalid();
  }

  return finding.findingId;
}

function validSeveritySources(finding: Record<string, unknown>): boolean {
  return (
    boundedArray(finding.severitySources, PUBLIC_VULN_SOURCES.length) &&
    !!finding.severitySources.length &&
    !finding.severitySources.some(
      (source, index, all) =>
        typeof source !== 'string' ||
        !PUBLIC_VULN_SOURCES.includes(source) ||
        (index > 0 && String(all[index - 1]) >= source),
    )
  );
}

function validateVulnFinding(finding: unknown): string {
  if (
    !object(finding) ||
    !exact(finding, [
      'findingId',
      'cveId',
      'ecosystem',
      'packageName',
      'installedVersion',
      'severity',
      'severitySources',
      'provenanceRef',
      'fixedVersion',
      ...(Object.hasOwn(finding, 'advisory') ? ['advisory'] : []),
    ]) ||
    typeof finding.findingId !== 'string' ||
    !/^vuln-[a-f0-9]{64}$/.test(finding.findingId) ||
    !publicVulnerabilityId(finding.cveId, finding.ecosystem as PackageEcosystem) ||
    !isPublicEcosystem(finding.ecosystem) ||
    !publicPackageName(finding.packageName, finding.ecosystem) ||
    !publicPackageVersion(finding.installedVersion) ||
    !['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(finding.severity as string) ||
    !validSeveritySources(finding) ||
    typeof finding.provenanceRef !== 'string' ||
    !/^target-[a-f0-9]{64}$/.test(finding.provenanceRef) ||
    (finding.fixedVersion !== null && !publicPackageVersion(finding.fixedVersion))
  ) {
    return invalid();
  }

  return finding.findingId;
}

function validatePublicPayload(
  check: string,
  item: Record<string, unknown>,
  report: ArchiveScanReport,
): void {
  if (check === 'sbom') {
    return validatePublicSbom(item.sbom, report);
  }

  if (!boundedArray(item.findings)) {
    return invalid();
  }

  const seen = new Set<string>();
  for (const finding of item.findings) {
    const id = check === 'secret' ? validateSecretFinding(finding) : validateVulnFinding(finding);
    rememberUnique(seen, id);
  }

  if (check === 'vuln') {
    validateAdvisoryBudget(item.findings as import('./vuln-findings.js').VulnFinding[]);
  }
}

export function assertArchiveDbFreshness(
  report: ArchiveScanReport,
  now = Date.now(),
  policy: CveDbPolicy = LEGACY_DB_POLICY,
): void {
  if (report.vuln && report.vuln.outcome !== 'failed' && report.vuln.db) {
    if (policy === CURRENT_DB_POLICY) {
      validateDbPolicyReceipt(report.vuln.db, report.vuln.dbPolicy, report.checkedAt, policy);
    }

    assertDbFreshness(report.vuln.db, report.checkedAt, policy);
    assertDbFreshness(report.vuln.db, now, policy);
  }
}

function validateEnvelope(report: ArchiveScanReport, requested: string[]): void {
  const order = ['secret', 'sbom', 'vuln'];

  if (
    !Array.isArray(requested) ||
    requested.length < 1 ||
    requested.length > 3 ||
    requested.some(
      (check, index) =>
        !order.includes(check) || (index > 0 && order.indexOf(requested[index - 1]) >= order.indexOf(check)),
    ) ||
    !exact(report, ['receipt', 'scannerVersion', 'checkedAt', 'metrics', ...requested]) ||
    report.scannerVersion !== '0.69.3' ||
    !Number.isSafeInteger(report.checkedAt) ||
    report.checkedAt < 1 ||
    !exact(report.receipt, [
      ...Object.keys(NGINX_ARCHIVE_TARGET),
      'layerDigests',
      'diffIds',
      'archiveSha256',
      'profileVersion',
      'resourcePolicyVersion',
      'checksVersion',
    ]) ||
    !validArchiveBinding({
      receipt: report.receipt,
      archivePath: '/tmp/trivy/jobs/00000000-0000-0000-0000-000000000000/image.tar',
    })
  ) {
    invalid();
  }
}

function validateMetrics(report: ArchiveScanReport): void {
  const limits = publicReceiptLimits(report.receipt) ?? L;
  const bounds = {
    wireBytes: limits.wireBytes,
    requests: limits.requests,
    compressedBytes: limits.compressedTotal,
    expandedBytes: limits.expandedTotal,
    entries: limits.entries,
    archiveBytes: limits.archiveBytes,
    reservationPeak: limits.scratchBytes,
    scratchPeak: limits.scratchBytes,
  };

  if (
    !exact(report.metrics, Object.keys(bounds)) ||
    Object.entries(bounds).some(([key, max]) => {
      const value = report.metrics[key as keyof typeof bounds];

      return !Number.isSafeInteger(value) || value < 0 || value > max;
    })
  ) {
    invalid();
  }
}

function vulnKeys(payload: 'reason' | 'findings', policy: CveDbPolicy): string[] {
  return ['outcome', payload, 'db', 'os', 'node', ...(policy === CURRENT_DB_POLICY ? ['dbPolicy'] : [])];
}

function unsupportedNode(item: Record<string, unknown>, publicImage: boolean): boolean {
  return (
    exact(item.node, ['outcome', 'reason']) &&
    item.node.outcome === 'unsupported' &&
    item.node.reason === (publicImage ? 'NODE_INVENTORY_UNKNOWN' : 'NODE_INVENTORY_ABSENT')
  );
}

function validateOutcome(
  check: string,
  item: Record<string, unknown>,
  report: ArchiveScanReport,
  publicImage: boolean,
  policy: CveDbPolicy,
): void {
  if (item.outcome === 'failed') {
    const detailed = Object.hasOwn(item, 'failureDetail');

    if (
      !exact(item, ['outcome', 'reason', ...(detailed ? ['failureDetail'] : [])]) ||
      !['SCAN_FAILED', 'SCAN_TIMEOUT', 'DB_UNAVAILABLE'].includes(item.reason as string) ||
      (detailed &&
        (!publicImage ||
          report.receipt.resourcePolicyVersion !== PUBLIC_IMAGE_RESOURCE_POLICY ||
          !isImageFailureDetail(item.failureDetail)))
    ) {
      invalid();
    }
  } else if (publicImage && check === 'sbom' && item.outcome === 'unsupported') {
    if (!exact(item, ['outcome', 'reason']) || item.reason !== 'SBOM_INVENTORY_UNKNOWN') {
      invalid();
    }
  } else if (check === 'vuln' && item.outcome === 'unsupported') {
    if (
      !exact(item, vulnKeys('reason', policy)) ||
      !['OS_EOL', 'OS_UNKNOWN'].includes(item.reason as string) ||
      !exact(item.os, ['outcome', 'reason']) ||
      item.os.outcome !== 'unsupported' ||
      item.os.reason !== item.reason ||
      !unsupportedNode(item, publicImage)
    ) {
      invalid();
    }
  } else if (item.outcome !== 'checked') {
    invalid();
  }
}

function validateCheckedPayload(
  check: string,
  item: Record<string, unknown>,
  report: ArchiveScanReport,
  publicImage: boolean,
): void {
  if (publicImage) {
    validatePublicPayload(check, item, report);
  }

  if (
    check === 'secret' &&
    (!exact(item, ['outcome', 'findings']) ||
      (!publicImage &&
        (!boundedArray(item.findings) ||
          !item.findings.every((finding) => exact(finding, secretFindingKeys)))))
  ) {
    invalid();
  }

  if (
    check === 'sbom' &&
    (!exact(item, ['outcome', 'sbom']) ||
      Reflect.ownKeys(item).length !== 2 ||
      (!publicImage &&
        (!exact(item.sbom, sbomKeys) || Reflect.ownKeys(item.sbom).length !== sbomKeys.length)))
  ) {
    invalid();
  }

  if (
    check === 'vuln' &&
    (!exact(item.os, ['outcome']) ||
      item.os.outcome !== 'checked' ||
      !(
        (exact(item.node, ['outcome']) && item.node.outcome === 'checked') ||
        unsupportedNode(item, publicImage)
      ))
  ) {
    invalid();
  }
}

function validateVulnDb(item: Record<string, unknown>, report: ArchiveScanReport, policy: CveDbPolicy): void {
  if (item.outcome === 'checked' && !exact(item, vulnKeys('findings', policy))) {
    invalid();
  }

  const db = item.db;

  if (
    !exact(db, [
      'envelopeVersion',
      'signer',
      'source',
      'schemaVersion',
      'artifactSha256',
      'metadataSha256',
      'dbSha256',
      'manifestDigest',
      'updatedAt',
      'downloadedAt',
      'nextUpdate',
    ]) ||
    db.envelopeVersion !== 1 ||
    db.schemaVersion !== 2 ||
    db.signer !== 'local-db-operator-v1' ||
    typeof db.manifestDigest !== 'string' ||
    !/^sha256:[a-f0-9]{64}$/.test(db.manifestDigest) ||
    db.source !== `ghcr.io/aquasecurity/trivy-db@${db.manifestDigest}` ||
    ['artifactSha256', 'metadataSha256', 'dbSha256'].some(
      (key) => typeof db[key] !== 'string' || !/^[a-f0-9]{64}$/.test(db[key] as string),
    ) ||
    ['updatedAt', 'downloadedAt', 'nextUpdate'].some(
      (key) =>
        typeof db[key] !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{1,9}Z$/.test(db[key] as string),
    )
  ) {
    invalid();
  }

  if (policy === CURRENT_DB_POLICY) {
    validateDbPolicyReceipt(
      db as unknown as import('./vuln-db-bundle.js').VerifiedDbIdentity,
      item.dbPolicy,
      report.checkedAt,
      policy,
    );
  }
}

export function validateArchiveReport(
  report: ArchiveScanReport,
  requested: string[],
  policy: CveDbPolicy = LEGACY_DB_POLICY,
): void {
  validateEnvelope(report, requested);
  const publicImage = isPublicReceipt(report.receipt);
  validateMetrics(report);

  for (const check of requested) {
    const item: unknown = report[check as 'secret' | 'sbom' | 'vuln'];

    if (!object(item)) {
      return invalid();
    }

    validateOutcome(check, item, report, publicImage, policy);

    // Validate the ORIGINAL envelope before any discriminator/version is added.
    // Never let a derived object's overwritten fields hide data that gets stored.
    if (item.outcome === 'checked') {
      validateCheckedPayload(check, item, report, publicImage);
    }

    if (check === 'vuln' && item.outcome !== 'failed') {
      validateVulnDb(item, report, policy);
    }
  }
}
