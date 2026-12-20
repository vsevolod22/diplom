import {
  PUBLIC_ECOSYSTEMS,
  publicVulnerabilityId,
  publicVulnerabilityKind,
  type PackageEcosystem,
} from '../worker/public-image-evidence.js';
import { ADVISORY_SOURCES } from '../worker/vuln-advisory.js';
import { PUBLIC_VULN_SOURCES } from '../worker/vuln-findings.js';
import {
  githubAdvisorySummary,
  githubLine,
  githubPackageName,
  githubPackageVersion,
  githubRuleId,
} from '../github/github-report.js';
import { exact, object } from './response.js';
import { safeRemediationFields } from './remediation-identifiers.js';

const matches = (v: unknown, pattern: RegExp) => typeof v === 'string' && pattern.test(v);
const member = (v: unknown, values: readonly unknown[]) => values.includes(v);
const severity = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const states = ['available', 'missing', 'invalid', 'redacted', 'truncated', 'unsupported', 'omitted'];
const list = (v: unknown, values: readonly unknown[], max: number) =>
  Array.isArray(v) && v.length <= max && new Set(v).size === v.length && v.every((x) => member(x, values));
const advisoryId = /^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i;

export function isGitHubSourceFindingId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^(?:advisory-[1-9]\d{0,2}|secret-[1-9]\d{0,2}|config-[1-9]\d{0,2})$/.test(value)
  );
}

// Source-report citations share the immutable data-only projection rules with
// image findings, but never inherit image free text or raw evidence fields.
export function safeGitHubSourceFinding(value: unknown): boolean {
  if (!object(value)) {
    return false;
  }

  const f = value;

  if (f.check === 'vuln') {
    const fixedVersions = Object.hasOwn(f, 'fixedVersions');
    const summary = Object.hasOwn(f, 'summary');

    return (
      exact(f, [
        'check',
        'findingId',
        'severity',
        'advisoryId',
        'reportedFix',
        'packageName',
        'installedVersion',
        'fixedVersion',
        ...(fixedVersions ? ['fixedVersions'] : []),
        ...(summary ? ['summary'] : []),
      ]) &&
      (!summary || githubAdvisorySummary(f.summary)) &&
      member(f.severity, severity) &&
      typeof f.findingId === 'string' &&
      /^advisory-[1-9]\d{0,2}$/.test(f.findingId) &&
      typeof f.advisoryId === 'string' &&
      advisoryId.test(f.advisoryId) &&
      typeof f.reportedFix === 'boolean' &&
      githubPackageName(f.packageName) &&
      githubPackageVersion(f.installedVersion) &&
      (f.fixedVersion === null || githubPackageVersion(f.fixedVersion)) &&
      f.reportedFix === (f.fixedVersion !== null || fixedVersions) &&
      (!fixedVersions ||
        (f.fixedVersion === null &&
          Array.isArray(f.fixedVersions) &&
          f.fixedVersions.length >= 2 &&
          f.fixedVersions.length <= 12 &&
          f.fixedVersions.every((version) => githubPackageVersion(version)) &&
          new Set(f.fixedVersions).size === f.fixedVersions.length))
    );
  }

  if (f.check !== 'secret' && f.check !== 'config') {
    return false;
  }

  const prefix = f.check === 'secret' ? 'secret-' : 'config-';

  return (
    exact(f, ['check', 'findingId', 'severity', 'ruleId', 'line']) &&
    f.severity === 'UNKNOWN' &&
    typeof f.findingId === 'string' &&
    f.findingId.startsWith(prefix) &&
    /^[1-9]\d{0,2}$/.test(f.findingId.slice(prefix.length)) &&
    githubRuleId(f.ruleId) &&
    (f.line === null || githubLine(f.line))
  );
}

// Reopened historical citations must satisfy the same data-only projection shape.
// A valid SQLite/content hash alone does not authorize extra free text or raw evidence.
export function safeHistoryFinding(value: unknown): boolean {
  if (!object(value) || !member(value.severity, severity)) {
    return false;
  }

  const f = value;

  // Source finding ids are structurally distinct from image finding ids.
  if (isGitHubSourceFindingId(f.findingId)) {
    return safeGitHubSourceFinding(f);
  }

  if (f.check === 'secret') {
    return (
      exact(f, ['check', 'findingId', 'severity', 'ruleId', 'line', 'evidenceRef']) &&
      f.severity === 'UNKNOWN' &&
      matches(f.findingId, /^secret-\d{1,6}-\d{1,6}$/) &&
      matches(f.ruleId, /^rule-[a-f0-9]{16}$/) &&
      matches(f.evidenceRef, /^result-\d{1,6}-secret-\d{1,6}$/) &&
      (f.line === null ||
        (Number.isSafeInteger(f.line) && (f.line as number) >= 0 && (f.line as number) <= 10000000))
    );
  }

  if (f.check === 'config') {
    return (
      exact(f, [
        'check',
        'findingId',
        'severity',
        'ruleId',
        'classification',
        'configDigest',
        'manifestDigest',
        'location',
      ]) &&
      matches(f.findingId, /^sha256:[a-f0-9]{64}$/) &&
      f.severity === 'MEDIUM' &&
      f.ruleId === 'IMGCFG_USER_ROOT' &&
      member(f.classification, ['DEFAULT_ROOT', 'NUMERIC_ROOT']) &&
      matches(f.configDigest, /^sha256:[a-f0-9]{64}$/) &&
      matches(f.manifestDigest, /^sha256:[a-f0-9]{64}$/) &&
      f.location === '/config/User'
    );
  }

  if (f.check !== 'vuln') {
    return false;
  }

  const base = [
    'check',
    'findingId',
    'severity',
    'cveId',
    'ecosystem',
    'severitySources',
    'provenanceRef',
    'fixedVersionReported',
    'advisoryState',
  ];
  const advisory = ['assessments', 'conflictState', 'conflicts', 'limitations'];
  const publicFinding = Object.hasOwn(f, 'identifierKind');
  const severitySources = publicFinding ? PUBLIC_VULN_SOURCES : ADVISORY_SOURCES;
  // Old public citations remain readable; new citations carry all three fields,
  // never a partial package identity. Legacy findings cannot add these fields.
  const remediation = ['packageName', 'installedVersion', 'fixedVersion'];
  const hasRemediation = publicFinding && remediation.some((key) => Object.hasOwn(f, key));

  if (hasRemediation && (!safeRemediationFields(f) || f.fixedVersionReported !== (f.fixedVersion !== null))) {
    return false;
  }

  const keys = publicFinding ? [...base, 'identifierKind', ...(hasRemediation ? remediation : [])] : base;

  if (
    !exact(f, f.advisoryState === 'unknown' ? keys : [...keys, ...advisory]) ||
    !matches(f.findingId, /^vuln-[a-f0-9]{64}$/) ||
    (publicFinding
      ? !member(f.ecosystem, PUBLIC_ECOSYSTEMS) ||
        !publicVulnerabilityId(f.cveId, f.ecosystem as PackageEcosystem) ||
        f.identifierKind !== publicVulnerabilityKind(f.cveId, f.ecosystem as PackageEcosystem)
      : !matches(f.cveId, /^CVE-\d{4}-\d{4,12}$/) || !member(f.ecosystem, ['apk', 'npm'])) ||
    !Array.isArray(f.severitySources) ||
    !f.severitySources.length ||
    !list(f.severitySources, severitySources, severitySources.length) ||
    !matches(f.provenanceRef, /^target-[a-f0-9]{64}$/) ||
    typeof f.fixedVersionReported !== 'boolean'
  ) {
    return false;
  }

  if (f.advisoryState === 'unknown') {
    return true;
  }

  if (
    !member(f.advisoryState, ['available', 'omitted']) ||
    !member(f.conflictState, ['none', 'present', 'unknown']) ||
    !list(f.conflicts, ['title', 'description', 'severity', 'fixedVersion', 'cvss'], 5) ||
    !list(
      f.limitations,
      [
        'invalid_metadata',
        'redaction',
        'field_limit',
        'assessment_limit',
        'reference_limit',
        'finding_budget',
        'scan_budget',
        'report_budget',
      ],
      8,
    ) ||
    !Array.isArray(f.assessments) ||
    f.assessments.length > 16
  ) {
    return false;
  }

  return f.assessments.every((a) => {
    if (
      !exact(a, ['source', 'severity', 'fixedVersionReported', 'cvss']) ||
      !member(a.source, ADVISORY_SOURCES) ||
      !member(a.severity, [...severity, null]) ||
      typeof a.fixedVersionReported !== 'boolean'
    ) {
      return false;
    }

    if (a.cvss === null) {
      return true;
    }

    const c = a.cvss;

    return (
      exact(c, ['family', 'version', 'versionState', 'reportedScore', 'scoreState', 'vectorState']) &&
      member(c.family, ['v2', 'v3']) &&
      member(c.version, ['2.0', '3.0', '3.1', null]) &&
      member(c.versionState, states) &&
      member(c.scoreState, ['available', 'missing', 'invalid']) &&
      member(c.vectorState, states) &&
      (c.scoreState === 'available'
        ? typeof c.reportedScore === 'number' &&
          Number.isFinite(c.reportedScore) &&
          c.reportedScore >= 0 &&
          c.reportedScore <= 10
        : c.reportedScore === null)
    );
  });
}
