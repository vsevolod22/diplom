import { createHash } from 'node:crypto';
import { allocateAdvisoryBudget, normalizeAdvisory, plainObject, type AdvisoryV1 } from './vuln-advisory.js';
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
  severity: 'UNKNOWN' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  severitySources: string[];
  provenanceRef: string;
  fixedVersion: string | null;
  advisory?: AdvisoryV1 | null;
};
export const MAX_VULN_FINDINGS = 1000;
const imagePattern = /^registry-1\.docker\.io\/library\/alpine@sha256:[a-f0-9]{64}$/;
const versionPattern = /^[A-Za-z0-9][A-Za-z0-9._+~:-]{0,79}$/;
const apkNamePattern = /^[a-z0-9][a-z0-9._+-]{0,127}$/;
const npmNamePattern = /^(?:@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._-]*)$/;
const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
// Only recognized advisory authorities can leave this boundary as text.
const sources = new Set([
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

const object = (value: unknown): value is Record<string, unknown> => plainObject(value);
function validSource(value: unknown): value is string {
  return typeof value === 'string' && sources.has(value);
}

function validVersion(value: unknown): value is string {
  return typeof value === 'string' && versionPattern.test(value);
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

export function parseVulnFindings(
  value: unknown,
  image: string,
  platform: string,
  binding?: ArchiveBinding,
): VulnFinding[] {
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
      : value.Metadata.OS.Family !== 'alpine' || !validVersion(value.Metadata.OS.Name)) ||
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

  const findings: VulnFinding[] = [];

  let count = 0;
  let verifiedOsCoverage = false;
  let packageCount = 0;

  if (value.Results.length === 0) {
    throw new Error('No vulnerability coverage');
  }

  const byLocation = new Map<string, VulnFinding>();
  for (const result of value.Results as unknown[]) {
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
      ? publicResultEcosystem(result, value.Metadata.OS.Family as string)
      : result.Type === 'alpine'
        ? 'apk'
        : 'npm';
    const validName = (name: unknown): name is string =>
      publicImage
        ? publicPackageName(name, ecosystem)
        : typeof name === 'string' &&
          name.length <= 128 &&
          (ecosystem === 'apk' ? apkNamePattern : npmNamePattern).test(name);
    const version = publicImage ? publicPackageVersion : validVersion;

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

    if (
      (publicImage ? result.Class === 'os-pkgs' : ecosystem === 'apk') &&
      ((Array.isArray(result.Packages) && result.Packages.length > 0) ||
        (!publicImage && Array.isArray(result.Vulnerabilities) && result.Vulnerabilities.length > 0))
    ) {
      verifiedOsCoverage = true;
    }

    // An empty/missing Vulnerabilities list is not proof of a scan without inventory.
    if (
      (!Array.isArray(result.Vulnerabilities) || result.Vulnerabilities.length === 0) &&
      (!Array.isArray(result.Packages) || result.Packages.length === 0)
    ) {
      throw new Error('No vulnerability coverage');
    }

    // Targets can contain local paths: retain only a bounded opaque provenance key.
    const targetRef = `target-${createHash('sha256').update(result.Target).digest('hex')}`;
    for (const raw of (result.Vulnerabilities ?? []) as unknown[]) {
      if (++count > MAX_VULN_FINDINGS) {
        throw new Error('Too many vulnerabilities');
      }

      if (
        !object(raw) ||
        typeof raw.VulnerabilityID !== 'string' ||
        (publicImage
          ? !publicVulnerabilityId(raw.VulnerabilityID, ecosystem) ||
            ((raw.VulnerabilityID.startsWith('TEMP-') || raw.VulnerabilityID.startsWith('DLA-')) &&
              value.Metadata.OS.Family !== 'debian')
          : !/^CVE-[0-9]{4}-[0-9]{4,12}$/.test(raw.VulnerabilityID)) ||
        !validName(raw.PkgName) ||
        !version(raw.InstalledVersion) ||
        typeof raw.Severity !== 'string' ||
        !severities.includes(raw.Severity as (typeof severities)[number]) ||
        (ecosystem === 'npm' && !validPackagePath(raw.PkgPath)) ||
        (publicImage && raw.PkgPath !== undefined && !validPackagePath(raw.PkgPath))
      ) {
        throw new Error('Invalid vulnerability');
      }

      if (publicImage) {
        const validPublicSource = (source: unknown) =>
          validSource(source) || (typeof source === 'string' && publicSources.has(source));

        if (
          (raw.SeveritySource !== undefined &&
            raw.SeveritySource !== null &&
            !validPublicSource(raw.SeveritySource)) ||
          (raw.VendorSeverity !== undefined &&
            (!object(raw.VendorSeverity) ||
              Object.entries(raw.VendorSeverity).some(
                ([source, level]) =>
                  !validPublicSource(source) ||
                  !Number.isInteger(level) ||
                  (level as number) < 0 ||
                  (level as number) > 4,
              )))
        ) {
          throw new Error('Invalid public severity source');
        }

        if (
          !Array.isArray(result.Packages) ||
          !result.Packages.some(
            (pkg) =>
              object(pkg) &&
              pkg.Name === raw.PkgName &&
              (ecosystem === 'deb'
                ? publicDebianVersion(pkg.Version, pkg.Epoch, pkg.Release)
                : pkg.Version) === raw.InstalledVersion,
          )
        ) {
          throw new Error('Vulnerability missing package inventory');
        }
      }

      // Missing/null source is not evidence that Alpine (or any vendor) supplied the severity.
      const sourceAllowed = (source: unknown): source is string =>
        validSource(source) || (publicImage && typeof source === 'string' && publicSources.has(source));
      const severitySources = new Set<string>([
        sourceAllowed(raw.SeveritySource) ? raw.SeveritySource : 'unknown',
      ]);

      if (object(raw.VendorSeverity)) {
        for (const [source, level] of Object.entries(raw.VendorSeverity)) {
          if (
            sourceAllowed(source) &&
            Number.isInteger(level) &&
            (level as number) >= 0 &&
            (level as number) <= 4
          ) {
            severitySources.add(source);
          }
        }
      }

      const fixedVersion = version(raw.FixedVersion) ? raw.FixedVersion : null;
      const provenanceRef =
        ecosystem === 'npm' || (publicImage && raw.PkgPath !== undefined)
          ? `target-${createHash('sha256')
              .update(JSON.stringify([result.Target, raw.PkgPath]))
              .digest('hex')}`
          : targetRef;
      const key = JSON.stringify([
        ...(binding ? [image, platform, 'vuln'] : []),
        ecosystem,
        provenanceRef,
        raw.VulnerabilityID,
        raw.PkgName,
        raw.InstalledVersion,
      ]);
      const advisory = normalizeAdvisory(raw, provenanceRef, raw.VulnerabilityID);
      const existing = byLocation.get(key);

      if (existing) {
        // Stable compatibility representative; never select the maximum severity.
        existing.severity = [existing.severity, raw.Severity as VulnFinding['severity']].sort()[0];
        existing.fixedVersion =
          [existing.fixedVersion, fixedVersion].filter((v): v is string => v !== null).sort()[0] ?? null;
        existing.advisory!.assessments.push(...advisory.assessments);
        existing.advisory!.limitations = [
          ...new Set([...existing.advisory!.limitations, ...advisory.limitations]),
        ];
        existing.severitySources = [...new Set([...existing.severitySources, ...severitySources])].sort();
        continue;
      }

      const finding: VulnFinding = {
        findingId: `vuln-${createHash('sha256').update(key).digest('hex')}`,
        cveId: raw.VulnerabilityID,
        ecosystem,
        packageName: raw.PkgName,
        installedVersion: raw.InstalledVersion,
        severity: raw.Severity as VulnFinding['severity'],
        severitySources: [...severitySources].sort(),
        provenanceRef,
        fixedVersion,
        advisory,
      };
      byLocation.set(key, finding);
      findings.push(finding);
    }
  }

  if (!verifiedOsCoverage) {
    throw new Error('No verified OS coverage');
  }

  return allocateAdvisoryBudget(findings);
}
