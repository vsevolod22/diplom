import { createHash } from 'node:crypto';
import type { CombinedOutcome } from './ledger.js';
import { MAX_FINDINGS } from '../worker/secret-findings.js';
import type { ImageSbom } from '../worker/cyclonedx-components.js';
import { MAX_VULN_FINDINGS, PUBLIC_VULN_SOURCES } from '../worker/vuln-findings.js';
import {
  PUBLIC_ECOSYSTEMS,
  publicOs,
  publicPackageName,
  publicPackageVersion,
  publicVulnerabilityId,
  type PackageEcosystem,
} from '../worker/public-image-evidence.js';
import { isPublicReceipt } from '../oci/public-image-policy.js';
import { plainObject, validateAdvisoryBudget } from '../worker/vuln-advisory.js';
import { assertArchiveDbFreshness, validateArchiveReport } from '../worker/archive-result-contract.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { CURRENT_DB_POLICY, LEGACY_DB_POLICY, type CveDbPolicy } from '../worker/cve-db-policy.mjs';
import { validateDbEvidence } from '../worker/cve-db-evidence.js';

export const MAX_SBOM_COMPONENTS = 1000;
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
export const sbomIdentifier = (value: unknown, max: number): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= max &&
  /^[A-Za-z0-9@][A-Za-z0-9@._+/-]*$/.test(value);
export const sbomObject = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  plainObject(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));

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

function validateSbomResult(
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

  const seen = new Set<string>();
  for (const component of sbom.components) {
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
          typeof source !== 'string' ||
          !sources.has(source) ||
          (i > 0 && f.severitySources[i - 1] >= source),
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

export function validateCombined(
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
    outcomes.length > 3 ||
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
    if (!['secret', 'sbom', 'vuln'].includes(item.check)) {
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
      validateSbomResult(item.sbom, archiveImage, publicReceipt);
    } else {
      validateVulnerabilityResult(item, policy, sources, archiveImage, publicReceipt);
    }
  }
}

export function validateStoredArchive(
  report: ArchiveScanReport,
  policy: CveDbPolicy = LEGACY_DB_POLICY,
): { requested: string[]; checked: CombinedOutcome[] } {
  const requested = ['secret', 'sbom', 'vuln'].filter((check) => Object.hasOwn(report, check));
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
