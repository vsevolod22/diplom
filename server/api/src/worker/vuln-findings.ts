import { createHash } from 'node:crypto';
import {
  advisoryAuthorities,
  advisoryVersion,
  isMember,
  plainObject as object,
  severities,
  type AdvisoryV1,
  type Severity,
} from './advisory-fields.js';
import { allocateAdvisoryBudget, normalizeAdvisory } from './vuln-advisory.js';
import { legacyPackageName, vulnFindingId, vulnLocationKey } from './vuln-identity.js';
import { validateArchiveJson, type ArchiveBinding } from '../oci/archive-identity.js';
import { isPublicReceipt } from '../oci/public-image-policy.js';
import {
  publicOs,
  publicPackageName,
  publicPackageVersion,
  publicResultEcosystem,
  publicDebianVersion,
  publicVulnerabilityId,
  type PackageEcosystem,
} from './public-image-evidence.js';

// Data-only normalizer. The caller must separately enforce a successful Trivy 0.69.3
// subprocess, bounded JSON input bytes, and an isolated, pinned scan invocation.
export type VulnFinding = {
  findingId: string;
  cveId: string;
  ecosystem: PackageEcosystem;
  packageName: string;
  installedVersion: string;
  severity: Severity;
  severitySources: string[];
  provenanceRef: string;
  fixedVersion: string | null;
  advisory?: AdvisoryV1 | null;
};
export const MAX_VULN_FINDINGS = 1000;
const imagePattern = /^registry-1\.docker\.io\/library\/alpine@sha256:[a-f0-9]{64}$/;
// 'unknown' is a fallback in the normalized result, never a scanner authority.
const sources = new Set<string>(advisoryAuthorities);

const publicSources = new Set([
  'debian',
  'pypi',
  'pip',
  'go-vulndb',
  'rustsec',
  'cargo',
  'maven',
  'nuget',
  'composer',
  'php-security-advisories',
]);
export const PUBLIC_VULN_SOURCES: readonly string[] = Object.freeze([
  'unknown',
  ...sources,
  ...publicSources,
]);

function sourceAllowed(value: unknown, publicImage: boolean): value is string {
  return typeof value === 'string' && (sources.has(value) || (publicImage && publicSources.has(value)));
}

function validVendorSeverity(source: string, level: unknown, publicImage: boolean): boolean {
  return (
    sourceAllowed(source, publicImage) &&
    Number.isInteger(level) &&
    (level as number) >= 0 &&
    (level as number) <= 4
  );
}

function validatePublicSeveritySources(raw: Record<string, unknown>): void {
  if (
    (raw.SeveritySource !== undefined &&
      raw.SeveritySource !== null &&
      !sourceAllowed(raw.SeveritySource, true)) ||
    (raw.VendorSeverity !== undefined &&
      (!object(raw.VendorSeverity) ||
        Object.entries(raw.VendorSeverity).some(
          ([source, level]) => !validVendorSeverity(source, level, true),
        )))
  ) {
    throw new Error('Invalid public severity source');
  }
}

function collectSeveritySources(raw: Record<string, unknown>, publicImage: boolean): Set<string> {
  // Missing/null source is not evidence that Alpine (or any vendor) supplied the severity.
  const severitySources = new Set<string>([
    sourceAllowed(raw.SeveritySource, publicImage) ? raw.SeveritySource : 'unknown',
  ]);

  if (object(raw.VendorSeverity)) {
    for (const [source, level] of Object.entries(raw.VendorSeverity)) {
      if (validVendorSeverity(source, level, publicImage)) {
        severitySources.add(source);
      }
    }
  }

  return severitySources;
}

function validResultTarget(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 512 &&
    // eslint-disable-next-line no-control-regex -- Intentionally reject control characters in scanner target names.
    !/[\x00-\x1f\x7f]/.test(value) &&
    !/(?:https?:\/\/|[?#])/.test(value)
  );
}

// Never propagate the path: only bounded relative ASCII segments contribute to the hash.
function validPackagePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 512 &&
    value
      .split('/')
      .every(
        (segment) =>
          segment.length > 0 &&
          segment.length <= 128 &&
          segment !== '.' &&
          segment !== '..' &&
          /^[A-Za-z0-9@._+-]+$/.test(segment),
      )
  );
}

function readReport(value: unknown, image: string, platform: string, binding?: ArchiveBinding) {
  const publicImage = !!binding && isPublicReceipt(binding.receipt);

  if (binding) {
    validateArchiveJson(value, binding);

    if (
      image !== `${binding.receipt.registry}/${binding.receipt.repository}@${binding.receipt.digest}` ||
      platform !== binding.receipt.platform
    ) {
      throw new Error('Unbound archive vulnerabilities');
    }
  }

  if (
    (!binding && !imagePattern.test(image)) ||
    platform !== 'linux/amd64' ||
    !object(value) ||
    value.SchemaVersion !== 2 ||
    value.ArtifactType !== 'container_image' ||
    value.ArtifactName !== (binding?.archivePath ?? image) ||
    !object(value.Metadata) ||
    (!binding &&
      (!Array.isArray(value.Metadata.RepoDigests) ||
        value.Metadata.RepoDigests.length !== 1 ||
        value.Metadata.RepoDigests[0] !== image)) ||
    !object(value.Metadata.ImageConfig) ||
    value.Metadata.ImageConfig.os !== 'linux' ||
    value.Metadata.ImageConfig.architecture !== 'amd64' ||
    !object(value.Metadata.OS) ||
    (publicImage
      ? !publicOs(value.Metadata.OS)
      : value.Metadata.OS.Family !== 'alpine' || !advisoryVersion(value.Metadata.OS.Name)) ||
    !Array.isArray(value.Results) ||
    value.Results.length > MAX_VULN_FINDINGS
  ) {
    throw new Error('Invalid or unbound vulnerability report');
  }

  // Archive workers project OS_EOL separately. Standalone Trivy may omit false EOSL.
  const eosl = value.Metadata.OS.EOSL;

  if (!binding && eosl !== undefined && eosl !== false) {
    throw new Error('Unsupported or invalid vulnerability OS evidence');
  }

  if (value.Results.length === 0) {
    throw new Error('No vulnerability coverage');
  }

  return {
    publicImage,
    os: value.Metadata.OS,
    results: value.Results as unknown[],
    archive: binding ? { image, platform } : undefined,
  };
}

function readTarget(result: unknown, report: ReturnType<typeof readReport>, packageCount: number) {
  const { publicImage, os } = report;

  if (
    !object(result) ||
    !validResultTarget(result.Target) ||
    (!publicImage &&
      !(
        (result.Class === 'os-pkgs' && result.Type === 'alpine') ||
        (result.Class === 'lang-pkgs' && result.Type === 'node-pkg')
      )) ||
    (result.Secrets !== undefined && (!Array.isArray(result.Secrets) || result.Secrets.length !== 0)) ||
    (result.Vulnerabilities !== undefined && !Array.isArray(result.Vulnerabilities)) ||
    (Array.isArray(result.Vulnerabilities) && result.Vulnerabilities.length > MAX_VULN_FINDINGS)
  ) {
    throw new Error('Invalid vulnerability result');
  }

  const ecosystem = publicImage
    ? publicResultEcosystem(result, os.Family as string)
    : result.Type === 'alpine'
      ? 'apk'
      : 'npm';
  const validName = (name: unknown): name is string =>
    publicImage ? publicPackageName(name, ecosystem) : legacyPackageName(name, ecosystem);
  const version = publicImage ? publicPackageVersion : advisoryVersion;

  if (result.Packages !== undefined) {
    if (!Array.isArray(result.Packages) || (packageCount += result.Packages.length) > MAX_VULN_FINDINGS) {
      throw new Error('Invalid package inventory');
    }

    for (const pkg of result.Packages as unknown[]) {
      if (
        !object(pkg) ||
        !validName(pkg.Name) ||
        !version(pkg.Version) ||
        (publicImage &&
          ecosystem === 'deb' &&
          publicDebianVersion(pkg.Version, pkg.Epoch, pkg.Release) === undefined)
      ) {
        throw new Error('Invalid package inventory');
      }
    }
  }

  const coversOs =
    (publicImage ? result.Class === 'os-pkgs' : ecosystem === 'apk') &&
    ((Array.isArray(result.Packages) && result.Packages.length > 0) ||
      (!publicImage && Array.isArray(result.Vulnerabilities) && result.Vulnerabilities.length > 0));

  // An empty/missing Vulnerabilities list is not proof of a scan without inventory.
  if (
    (!Array.isArray(result.Vulnerabilities) || result.Vulnerabilities.length === 0) &&
    (!Array.isArray(result.Packages) || result.Packages.length === 0)
  ) {
    throw new Error('No vulnerability coverage');
  }

  // Targets can contain local paths: retain only a bounded opaque provenance key.
  const targetRef = `target-${createHash('sha256').update(result.Target).digest('hex')}`;

  return {
    result,
    ecosystem,
    validName,
    version,
    packageCount,
    coversOs,
    targetRef,
    vulnerabilities: (result.Vulnerabilities ?? []) as unknown[],
  };
}

function readObservation(
  raw: unknown,
  report: ReturnType<typeof readReport>,
  target: ReturnType<typeof readTarget>,
) {
  const { publicImage, os, archive } = report;
  const { result, ecosystem, validName, version, targetRef } = target;

  if (
    !object(raw) ||
    typeof raw.VulnerabilityID !== 'string' ||
    (publicImage
      ? !publicVulnerabilityId(raw.VulnerabilityID, ecosystem) ||
        ((raw.VulnerabilityID.startsWith('TEMP-') || raw.VulnerabilityID.startsWith('DLA-')) &&
          os.Family !== 'debian')
      : !/^CVE-[0-9]{4}-[0-9]{4,12}$/.test(raw.VulnerabilityID)) ||
    !validName(raw.PkgName) ||
    !version(raw.InstalledVersion) ||
    !isMember(severities, raw.Severity) ||
    (ecosystem === 'npm' && !validPackagePath(raw.PkgPath)) ||
    (publicImage && raw.PkgPath !== undefined && !validPackagePath(raw.PkgPath))
  ) {
    throw new Error('Invalid vulnerability');
  }

  if (publicImage) {
    validatePublicSeveritySources(raw);

    if (
      !Array.isArray(result.Packages) ||
      !result.Packages.some(
        (pkg) =>
          object(pkg) &&
          pkg.Name === raw.PkgName &&
          (ecosystem === 'deb' ? publicDebianVersion(pkg.Version, pkg.Epoch, pkg.Release) : pkg.Version) ===
            raw.InstalledVersion,
      )
    ) {
      throw new Error('Vulnerability missing package inventory');
    }
  }

  const severitySources = collectSeveritySources(raw, publicImage);
  const fixedVersion = version(raw.FixedVersion) ? raw.FixedVersion : null;
  const provenanceRef =
    ecosystem === 'npm' || (publicImage && raw.PkgPath !== undefined)
      ? `target-${createHash('sha256')
          .update(JSON.stringify([result.Target, raw.PkgPath]))
          .digest('hex')}`
      : targetRef;
  const location = {
    ecosystem,
    provenanceRef,
    cveId: raw.VulnerabilityID,
    packageName: raw.PkgName,
    installedVersion: raw.InstalledVersion,
  };
  const key = vulnLocationKey(location, archive);
  const advisory = normalizeAdvisory(raw, provenanceRef, raw.VulnerabilityID);

  return {
    key,
    location,
    severity: raw.Severity,
    severitySources,
    fixedVersion,
    advisory,
  };
}

export function parseVulnFindings(
  value: unknown,
  image: string,
  platform: string,
  binding?: ArchiveBinding,
): VulnFinding[] {
  const report = readReport(value, image, platform, binding);
  const byLocation = new Map<string, VulnFinding & { advisory: AdvisoryV1 }>();
  let count = 0;
  let packageCount = 0;
  let verifiedOsCoverage = false;

  for (const result of report.results) {
    const target = readTarget(result, report, packageCount);
    packageCount = target.packageCount;
    verifiedOsCoverage ||= target.coversOs;

    for (const raw of target.vulnerabilities) {
      if (++count > MAX_VULN_FINDINGS) {
        throw new Error('Too many vulnerabilities');
      }

      const { key, location, severity, severitySources, fixedVersion, advisory } = readObservation(
        raw,
        report,
        target,
      );
      const existing = byLocation.get(key);

      if (existing) {
        // Stable compatibility representative; never select the maximum severity.
        existing.severity = [existing.severity, severity].sort()[0];
        existing.fixedVersion =
          [existing.fixedVersion, fixedVersion].filter((v): v is string => v !== null).sort()[0] ?? null;
        existing.advisory.assessments.push(...advisory.assessments);
        existing.advisory.limitations = [
          ...new Set([...existing.advisory.limitations, ...advisory.limitations]),
        ];
        existing.severitySources = [...new Set([...existing.severitySources, ...severitySources])].sort();
        continue;
      }

      byLocation.set(key, {
        findingId: vulnFindingId(key),
        cveId: location.cveId,
        ecosystem: location.ecosystem,
        packageName: location.packageName,
        installedVersion: location.installedVersion,
        severity,
        severitySources: [...severitySources].sort(),
        provenanceRef: location.provenanceRef,
        fixedVersion,
        advisory,
      });
    }
  }

  if (!verifiedOsCoverage) {
    throw new Error('No verified OS coverage');
  }

  return allocateAdvisoryBudget([...byLocation.values()]);
}
