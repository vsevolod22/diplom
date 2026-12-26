import type { Finding as ConfigFinding } from '../image-config/contract.js';
import type { PublicIdentifierCounts } from '../scans/public-vulnerability-identifiers.js';
import {
  PUBLIC_ECOSYSTEMS,
  publicVulnerabilityId,
  publicVulnerabilityKind,
  type PackageEcosystem,
} from '../worker/public-image-evidence.js';
import { ADVISORY_SOURCES, validateAdvisory } from '../worker/vuln-advisory.js';
import { PUBLIC_VULN_SOURCES } from '../worker/vuln-findings.js';
import { CEILINGS } from './policy.js';
import { safeRemediationFields, type RemediationFields } from './remediation-identifiers.js';
import type { Coverage } from './report-coverage.js';
import {
  contextLimit,
  invalidReport,
  match,
  nullableEnum,
  record,
  reportChecks,
  type Check,
} from './report-validation.js';
import { exact } from './response.js';

const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export type SafeFinding = {
  findingId: string;
  check: Check;
  severity: string;
  [key: string]: unknown;
} & Partial<RemediationFields>;

function secretFinding(f: Record<string, unknown>): SafeFinding {
  if (
    f.line !== null &&
    (!Number.isSafeInteger(f.line) || (f.line as number) < 0 || (f.line as number) > 10_000_000)
  ) {
    return invalidReport();
  }

  return {
    check: 'secret',
    findingId: match(f.findingId, /^secret-\d{1,6}-\d{1,6}$/),
    severity: 'UNKNOWN',
    ruleId: match(f.ruleId, /^rule-[a-f0-9]{16}$/),
    line: f.line,
    evidenceRef: match(f.evidenceRef, /^result-\d{1,6}-secret-\d{1,6}$/),
  };
}

function assessmentFacts(value: unknown) {
  const assessment = record(value);
  const cvss = assessment.cvss === null ? null : record(assessment.cvss);

  return {
    source: nullableEnum(assessment.source, ADVISORY_SOURCES),
    severity: nullableEnum(assessment.severity, severities),
    fixedVersionReported: assessment.fixedVersion !== null,
    cvss: cvss
      ? {
          family: cvss.family,
          version: cvss.version,
          versionState: cvss.versionState,
          reportedScore: cvss.reportedScore,
          scoreState: cvss.scoreState,
          vectorState: cvss.vectorState,
        }
      : null,
  };
}

function advisoryFacts(value: unknown, cveId: string) {
  if (value == null) {
    return { advisoryState: 'unknown' };
  }

  validateAdvisory(value, cveId);
  const advisory = record(value);

  if (!Array.isArray(advisory.assessments)) {
    return invalidReport();
  }

  return {
    assessments: advisory.assessments.map(assessmentFacts),
    advisoryState: advisory.state,
    conflictState: advisory.conflictState,
    conflicts: advisory.conflicts,
    limitations: advisory.limitations,
  };
}

function vulnerabilityFinding(f: Record<string, unknown>, publicProfile: boolean): SafeFinding {
  const severity = nullableEnum(f.severity, severities);

  if (
    !severity ||
    !(publicProfile ? PUBLIC_ECOSYSTEMS : ['apk', 'npm']).includes(f.ecosystem as PackageEcosystem) ||
    !Array.isArray(f.severitySources) ||
    !f.severitySources.length ||
    f.severitySources.some(
      (source) => !(publicProfile ? PUBLIC_VULN_SOURCES : ADVISORY_SOURCES).includes(source),
    )
  ) {
    return invalidReport();
  }

  if (
    publicProfile
      ? !publicVulnerabilityId(f.cveId, f.ecosystem as PackageEcosystem)
      : typeof f.cveId !== 'string' || !/^CVE-\d{4}-\d{4,12}$/.test(f.cveId)
  ) {
    return invalidReport();
  }

  const safe: SafeFinding = {
    check: 'vuln',
    findingId: match(f.findingId, /^vuln-[a-f0-9]{64}$/),
    severity,
    cveId: f.cveId,
    ...(publicProfile
      ? { identifierKind: publicVulnerabilityKind(f.cveId, f.ecosystem as PackageEcosystem) }
      : {}),
    ecosystem: f.ecosystem,
    severitySources: [...f.severitySources],
    provenanceRef: match(f.provenanceRef, /^target-[a-f0-9]{64}$/),
    fixedVersionReported: f.fixedVersion !== null,
  };

  if (publicProfile) {
    if (!safeRemediationFields(f)) {
      return invalidReport();
    }

    safe.packageName = f.packageName;
    safe.installedVersion = f.installedVersion;
    safe.fixedVersion = f.fixedVersion;
  }

  return Object.assign(safe, advisoryFacts(f.advisory, safe.cveId as string));
}

export type FindingSelection = { findingId: string; finding?: Record<string, unknown> };

// All checks share one ID namespace and one ceiling. Only a selected translation
// can retain a source row outside the sanitized findings.
export class ReportFindings {
  private readonly ids = new Set<string>();
  private readonly findings: SafeFinding[] = [];

  constructor(
    private readonly publicProfile: boolean,
    private readonly selection?: FindingSelection,
  ) {}

  private append(finding: SafeFinding) {
    if (this.ids.has(finding.findingId)) {
      return invalidReport();
    }

    if (this.findings.length >= CEILINGS.findings) {
      return contextLimit();
    }

    this.ids.add(finding.findingId);
    this.findings.push(finding);
  }

  addRow(check: 'secret' | 'vuln', value: unknown) {
    const row = record(value);
    const safe = check === 'secret' ? secretFinding(row) : vulnerabilityFinding(row, this.publicProfile);
    this.append(safe);

    if (check === 'vuln' && this.selection?.findingId === safe.findingId) {
      this.selection.finding = row;
    }
  }

  addConfig(f: ConfigFinding) {
    this.append({
      check: 'config',
      findingId: f.findingId,
      severity: f.severity,
      ruleId: f.ruleId,
      classification: f.classification,
      configDigest: f.configDigest,
      manifestDigest: f.manifestDigest,
      location: f.location,
    });
  }

  sorted() {
    return this.findings.sort((a, b) => (a.findingId < b.findingId ? -1 : a.findingId > b.findingId ? 1 : 0));
  }
}

function countIdentifier(counts: PublicIdentifierCounts, kind: unknown) {
  switch (kind) {
    case 'cve':
      counts.cve++;
      break;
    case 'debian-temp':
      counts.debianTemp++;
      break;
    case 'debian-dla':
      counts.debianDla = (counts.debianDla ?? 0) + 1;
      break;
    default:
      return invalidReport();
  }
}

function validateIdentifierCounts(value: unknown, counts: PublicIdentifierCounts) {
  const saved = record(value);
  const hasDla = Object.hasOwn(saved, 'debianDla');

  if (
    !exact(saved, ['cve', 'debianTemp', ...(hasDla ? ['debianDla'] : [])]) ||
    saved.cve !== counts.cve ||
    saved.debianTemp !== counts.debianTemp ||
    (hasDla ? saved.debianDla : 0) !== (counts.debianDla ?? 0)
  ) {
    return invalidReport();
  }
}

export function publicFindingCounts(
  status: Record<string, unknown>,
  coverage: Record<Check, Coverage>,
  findings: readonly SafeFinding[],
) {
  // Count the full dataset, including verified zeroes. A checked SBOM contributes
  // no findings; its component count belongs to coverage.
  const byCheck = Object.fromEntries<number | null>(
    reportChecks.map((check) => [check, coverage[check].outcome === 'checked' ? 0 : null]),
  );
  const bySeverity = Object.fromEntries<number>(severities.map((severity) => [severity, 0]));
  const identifierCounts: PublicIdentifierCounts = { cve: 0, debianTemp: 0 };
  const checkedVuln = coverage.vuln.outcome === 'checked';

  for (const finding of findings) {
    const count = byCheck[finding.check];

    if (count !== null) {
      byCheck[finding.check] = count + 1;
    }

    bySeverity[finding.severity]++;

    if (checkedVuln && finding.check === 'vuln') {
      countIdentifier(identifierCounts, finding.identifierKind);
    }
  }

  if (checkedVuln) {
    validateIdentifierCounts(status.identifierCounts, identifierCounts);
  }

  return { findingCounts: { byCheck, bySeverity }, ...(checkedVuln ? { identifierCounts } : {}) };
}

export type PublicFindingCounts = ReturnType<typeof publicFindingCounts>;
