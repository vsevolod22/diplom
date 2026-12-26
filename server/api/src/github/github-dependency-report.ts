import { join } from 'node:path';
import { plainObject } from '../worker/vuln-advisory.js';
import type { GitHubDependencyLockType } from './github-dependency-locks.js';
import {
  GITHUB_ADVISORY_LIMIT,
  GITHUB_FIXED_VERSIONS_LIMIT,
  GITHUB_PACKAGE_LIMIT,
  githubPackageName,
  githubPackageVersion,
  sanitizeGitHubAdvisorySummary,
  type GitHubAdvisory,
  type GitHubPackage,
} from './github-report.js';

const advisoryId = /^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i;
const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export type Lock = { manifest: string; name: string; scannerType: GitHubDependencyLockType };
export type StagedLock = Lock & { directory: string };
type Coverage = 'checked' | 'partial' | 'failed';
type LockResult = { packages: unknown[]; vulnerabilities: unknown[]; incomplete: boolean };
type ScannerPackage = { Name: string; Version: string; Identifier?: unknown };
export type DependencyScan<T> = {
  mode: 'sbom' | 'vuln';
  limit: number;
  collect: (result: LockResult, lock: StagedLock, add: (row: T) => void) => Coverage;
};

function lockTarget(value: unknown, lock: StagedLock): boolean {
  return value === lock.name || value === `./${lock.name}` || value === join(lock.directory, lock.name);
}

function isScannerPackage(value: unknown): value is ScannerPackage {
  return plainObject(value) && githubPackageName(value.Name) && githubPackageVersion(value.Version);
}

// Only inventory requires a matching npm PURL. Advisory binding uses name and version.
function matchesPackageUrl({ Name, Version, Identifier }: ScannerPackage): boolean {
  if (!plainObject(Identifier) || typeof Identifier.PURL !== 'string' || Identifier.PURL.length > 512) {
    return false;
  }

  const match = /^pkg:npm\/([^?#]+)@([^/?#]+)$/.exec(Identifier.PURL);

  if (!match) {
    return false;
  }

  try {
    return decodeURIComponent(match[1]) === Name && decodeURIComponent(match[2]) === Version;
  } catch {
    return false;
  }
}

function lockResult(
  value: unknown,
  lock: StagedLock,
  mode: 'sbom' | 'vuln',
): LockResult | 'partial' | 'failed' {
  if (
    !plainObject(value) ||
    value.SchemaVersion !== 2 ||
    value.ArtifactType !== 'filesystem' ||
    value.ArtifactName !== lock.directory
  ) {
    return 'failed';
  }

  if (value.Results === undefined) {
    return 'partial';
  }

  if (!Array.isArray(value.Results)) {
    return 'failed';
  }

  const matches = value.Results.filter(
    (result) =>
      plainObject(result) &&
      result.Class === 'lang-pkgs' &&
      result.Type === lock.scannerType &&
      lockTarget(result.Target, lock),
  );

  if (matches.length !== 1) {
    return value.Results.length === 0 ? 'partial' : 'failed';
  }

  const { Packages, Vulnerabilities }: { Packages?: unknown; Vulnerabilities?: unknown } = matches[0];
  const vulnerabilities = mode === 'sbom' || Vulnerabilities === undefined ? [] : Vulnerabilities;

  if (!Array.isArray(vulnerabilities)) {
    return 'failed';
  }

  if (!Array.isArray(Packages)) {
    return 'partial';
  }

  return { packages: Packages, vulnerabilities, incomplete: value.Results.length !== 1 };
}

function inventory(result: LockResult, lock: StagedLock, add: (pkg: GitHubPackage) => void): Coverage {
  let skipped = result.incomplete;
  for (const item of result.packages) {
    if (isScannerPackage(item) && matchesPackageUrl(item)) {
      add({ manifest: lock.manifest, name: item.Name, version: item.Version });
    } else {
      skipped = true;
    }
  }

  return skipped ? 'partial' : 'checked';
}

function reportedFix(value: unknown): Pick<GitHubAdvisory, 'fixedVersion' | 'fixedVersions'> | null {
  if (value == null || value === '') {
    return { fixedVersion: null };
  }

  if (githubPackageVersion(value)) {
    return { fixedVersion: value };
  }

  if (typeof value !== 'string' || value.length > GITHUB_FIXED_VERSIONS_LIMIT * 130) {
    return null;
  }

  // Trivy reports separate fixed versions for different release lines as a comma-separated list.
  const entries = value.split(',').map((entry) => entry.trim());

  if (entries.length > GITHUB_FIXED_VERSIONS_LIMIT || !entries.every(githubPackageVersion)) {
    return null;
  }

  const versions = [...new Set(entries)].sort();

  return versions.length === 1
    ? { fixedVersion: versions[0] }
    : { fixedVersion: null, fixedVersions: versions };
}

function advisorySummary(value: Record<string, unknown>): string | undefined {
  // Trivy titles are the most compact impact phrase; fall back to a bounded
  // Description excerpt. Both are sanitized before persistence or provider use.
  return sanitizeGitHubAdvisorySummary(value.Title) ?? sanitizeGitHubAdvisorySummary(value.Description);
}

function parseAdvisory(
  item: unknown,
  lock: StagedLock,
  packages: ReadonlySet<string>,
): { finding: GitHubAdvisory; incomplete: boolean } | null {
  if (
    !plainObject(item) ||
    typeof item.VulnerabilityID !== 'string' ||
    !advisoryId.test(item.VulnerabilityID) ||
    !githubPackageName(item.PkgName) ||
    !githubPackageVersion(item.InstalledVersion) ||
    !packages.has(`${item.PkgName}@${item.InstalledVersion}`)
  ) {
    return null;
  }

  // Keep a finding bound to a known package even if its severity or fix is unusable.
  const reportedSeverity = typeof item.Severity === 'string' ? item.Severity.toUpperCase() : undefined;
  const severity = severities.find((level) => level === reportedSeverity);
  const fix = reportedFix(item.FixedVersion);
  const id = item.VulnerabilityID.toUpperCase();
  const summary = advisorySummary(item);

  return {
    incomplete: !severity || !fix,
    finding: {
      manifest: lock.manifest,
      id: id.startsWith('GHSA-') ? `GHSA-${id.slice(5).toLowerCase()}` : id,
      packageName: item.PkgName,
      installedVersion: item.InstalledVersion,
      ...(fix ?? { fixedVersion: null }),
      severity: severity ?? 'UNKNOWN',
      ...(summary === undefined ? {} : { summary }),
    },
  };
}

function vulnerabilityFindings(
  result: LockResult,
  lock: StagedLock,
  add: (finding: GitHubAdvisory) => void,
): Coverage {
  const packages = new Set<string>();
  let incomplete = result.incomplete;
  for (const pkg of result.packages) {
    if (isScannerPackage(pkg)) {
      packages.add(`${pkg.Name}@${pkg.Version}`);
    } else {
      incomplete = true;
    }
  }
  for (const item of result.vulnerabilities) {
    const parsed = parseAdvisory(item, lock, packages);

    if (!parsed) {
      incomplete = true;
      continue;
    }

    incomplete ||= parsed.incomplete;
    add(parsed.finding);
  }

  return incomplete ? 'partial' : 'checked';
}

export const packageScan: DependencyScan<GitHubPackage> = {
  mode: 'sbom',
  limit: GITHUB_PACKAGE_LIMIT,
  collect: inventory,
};

export const advisoryScan: DependencyScan<GitHubAdvisory> = {
  mode: 'vuln',
  limit: GITHUB_ADVISORY_LIMIT,
  collect: vulnerabilityFindings,
};

export function createDependencyReport<T>(scan: DependencyScan<T>, incomplete: boolean) {
  const rows: T[] = [];
  const seen = new Set<string>();
  let covered = false;

  function add(row: T) {
    const key = JSON.stringify(row);

    if (seen.has(key)) {
      return;
    }

    if (rows.length === scan.limit) {
      incomplete = true;

      return;
    }

    seen.add(key);
    rows.push(row);
  }

  function record(coverage: Coverage) {
    covered ||= coverage !== 'failed';
    incomplete ||= coverage !== 'checked';
  }

  function parse(value: unknown, lock: StagedLock) {
    const result = lockResult(value, lock, scan.mode);
    record(typeof result === 'string' ? result : scan.collect(result, lock, add));
  }

  function finish() {
    const outcome: Coverage = !covered ? 'failed' : incomplete ? 'partial' : 'checked';

    return { outcome, rows };
  }

  return { parse, record, finish };
}
