import { isActiveScanState } from '@/features/scan-status/state';
import { scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanCheck, ScanOutcome, ScanStatus } from '@/shared/api/scans/scanTransport';
import { checkFreshness, dbFreshness, type FreshnessIssue } from './scoreFreshness';
import {
  isValidCount,
  resolveSeverity,
  vulnerabilityPenalty,
  type SeverityEvidence,
  type VulnerabilitySeverityCounts,
} from './vulnerabilitySeverity';

export { VULNERABILITY_WEIGHTS, type VulnerabilitySeverityCounts } from './vulnerabilitySeverity';

export const SECURITY_SCORE_VERSION = '1.0';

const CHECK_WEIGHTS = {
  vuln: 45,
  secret: 25,
  config: 20,
  sbom: 10,
} as const satisfies Record<ScanCheck, number>;
const CHECK_ORDER = ['vuln', 'secret', 'config', 'sbom'] as const;
export const SECRET_SIGNAL_WEIGHT = 8;
export const CONFIG_FINDING_WEIGHT = 12;

export type SecurityScoreOptions = {
  /** Shared wall-clock instant (Unix milliseconds); pass the same value to both sides of a comparison. */
  asOf: number;
  /** Supply only whole-report counts for this exact scan, never a page or a filtered result. */
  vulnerabilitySeverityCounts?: VulnerabilitySeverityCounts;
};

const LIMITS = {
  'partial-scan': 69,
  'scan-checks-unknown': 79,
  'os-coverage-incomplete': 69,
  'node-coverage-incomplete': 69,
  'check-time-unknown': 79,
  'check-too-old': 59,
  'db-freshness-unknown': 79,
  'db-stale': 59,
  'db-expired': 49,
  'high-vulnerability': 69,
  'critical-or-unknown-vulnerability': 39,
  'multiple-critical-or-unknown-vulnerabilities': 19,
  'possible-secrets': 79,
} as const satisfies Record<FreshnessIssue, number> & Record<string, number>;

type LimitReason = keyof typeof LIMITS;
export type SecurityScoreLimit = { reason: LimitReason; maximum: number; check?: ScanCheck };
export type SecurityScoreCheck = {
  check: ScanCheck;
  outcome: ScanOutcome | 'not-requested' | 'unknown' | 'pending' | 'incomplete';
  count: number | null;
  weight: number;
  deduction: number;
  points: number;
};
export type SecurityScoreResult = {
  version: typeof SECURITY_SCORE_VERSION;
  state: 'scored' | 'pending' | 'unavailable';
  score: number | null;
  subtotal: number;
  checks: SecurityScoreCheck[];
  limits: SecurityScoreLimit[];
  vulnerabilitySeverity: SeverityEvidence | null;
  /** Next scheduled model change due to evidence aging, if any. */
  refreshAt: number | null;
};

type Snapshot = ReturnType<typeof scanCheckSnapshot>;
type CheckResult = NonNullable<Snapshot['entries'][number]['result']>;
type CheckEvidence =
  | { outcome: 'checked'; count: number; result: CheckResult }
  | { outcome: Exclude<SecurityScoreCheck['outcome'], 'checked'>; count: null };

function hasConfigEvidence(report: ScanStatus['config'], count: number): boolean {
  if (report?.config.outcome !== 'checked') {
    return false;
  }

  const userChecked =
    report.rules[0].outcome === 'checked' && report.completedRuleIds[0] === 'IMGCFG_USER_ROOT';

  return userChecked && report.findings.length === count;
}

function checkedCount(check: ScanCheck, result: CheckResult, config: ScanStatus['config']): number | null {
  const count = check === 'sbom' ? result.componentCount : result.findingCount;

  if (!isValidCount(count)) {
    return null;
  }

  const emptyInventory = check === 'sbom' && count === 0;
  const missingUserEvidence = check === 'config' && !hasConfigEvidence(config, count);

  return emptyInventory || missingUserEvidence ? null : count;
}

function readEvidence(check: ScanCheck, snapshot: Snapshot, status: ScanStatus): CheckEvidence {
  const entry = snapshot.entries.find((item) => item.check === check);

  if (!entry) {
    const outcome = snapshot.requested.length > 0 ? 'not-requested' : 'unknown';

    return { outcome, count: null };
  }

  if (isActiveScanState(status.state)) {
    return { outcome: 'pending', count: null };
  }

  if (entry.outcome !== 'checked') {
    return { outcome: entry.outcome ?? 'unknown', count: null };
  }

  const { result } = entry;
  const confirmed = result?.coverage === 'image' && result.errorCode == null && result.reason === undefined;

  if (!confirmed) {
    return { outcome: 'incomplete', count: null };
  }

  const count = checkedCount(check, result, status.config);

  return count === null ? { outcome: 'incomplete', count } : { outcome: 'checked', count, result };
}

function limit(reason: LimitReason, check?: ScanCheck): SecurityScoreLimit {
  const maximum = LIMITS[reason];

  return check ? { reason, maximum, check } : { reason, maximum };
}

function severityLimits(counts: VulnerabilitySeverityCounts): SecurityScoreLimit[] {
  const reasons: LimitReason[] = [];
  const criticalOrUnknown = counts.CRITICAL + counts.UNKNOWN;

  if (criticalOrUnknown >= 3) {
    reasons.push('multiple-critical-or-unknown-vulnerabilities');
  } else if (criticalOrUnknown > 0) {
    reasons.push('critical-or-unknown-vulnerability');
  }

  if (counts.HIGH > 0) {
    reasons.push('high-vulnerability');
  }

  return reasons.map((reason) => limit(reason, 'vuln'));
}

type CheckAssessment = {
  contribution: SecurityScoreCheck;
  limits: SecurityScoreLimit[];
  severity?: SeverityEvidence;
  refreshAt?: number;
};

function scoreCheck(check: ScanCheck, count: number, penalty: number): SecurityScoreCheck {
  const weight = CHECK_WEIGHTS[check];
  const deduction = Math.min(weight, penalty);
  const points = weight - deduction;

  return { check, outcome: 'checked', count, weight, deduction, points };
}

function unscoredCheck(check: ScanCheck, evidence: CheckEvidence): SecurityScoreCheck {
  const { outcome, count } = evidence;
  const weight = CHECK_WEIGHTS[check];

  return { check, outcome, count, weight, deduction: 0, points: 0 };
}

function earliestChange(first = Infinity, second = Infinity): number {
  return Math.min(first, second);
}

function assessVulnerabilities(
  result: CheckResult,
  count: number,
  options: SecurityScoreOptions,
): CheckAssessment {
  const severity = resolveSeverity(count, options.vulnerabilitySeverityCounts);
  const penalty = vulnerabilityPenalty(severity.counts);
  const database = dbFreshness(result, options.asOf);
  const limits: SecurityScoreLimit[] = [];

  if (result.os?.outcome !== 'checked') {
    limits.push(limit('os-coverage-incomplete', 'vuln'));
  }

  if (result.node?.outcome !== 'checked') {
    limits.push(limit('node-coverage-incomplete', 'vuln'));
  }

  if (database.issue) {
    limits.push(limit(database.issue, 'vuln'));
  }

  return {
    contribution: scoreCheck('vuln', count, penalty),
    limits: [...limits, ...severityLimits(severity.counts)],
    severity,
    refreshAt: database.nextChangeAt,
  };
}

function assessCheck(
  check: ScanCheck,
  evidence: CheckEvidence,
  options: SecurityScoreOptions,
  canScore: boolean,
): CheckAssessment {
  if (!canScore || evidence.outcome !== 'checked') {
    return { contribution: unscoredCheck(check, evidence), limits: [] };
  }

  const { count, result } = evidence;

  // USER describes the pinned image itself and does not age.
  if (check === 'config') {
    const penalty = count * CONFIG_FINDING_WEIGHT;

    return { contribution: scoreCheck(check, count, penalty), limits: [] };
  }

  const { issue, nextChangeAt: refreshAt } = checkFreshness(result.checkedAt, options.asOf);
  const limits = issue ? [limit(issue, check)] : [];

  if (check === 'vuln') {
    const assessment = assessVulnerabilities(result, count, options);

    return {
      ...assessment,
      limits: [...limits, ...assessment.limits],
      refreshAt: earliestChange(refreshAt, assessment.refreshAt),
    };
  }

  const penalty = check === 'secret' ? count * SECRET_SIGNAL_WEIGHT : 0;

  if (penalty > 0) {
    limits.push(limit('possible-secrets', check));
  }

  const contribution = scoreCheck(check, count, penalty);

  return { contribution, limits, refreshAt };
}

function scoreState(state: ScanStatus['state'], score: number | null): SecurityScoreResult['state'] {
  if (score !== null) {
    return 'scored';
  }

  return isActiveScanState(state) ? 'pending' : 'unavailable';
}

function finalScore(subtotal: number, limits: readonly SecurityScoreLimit[]): number {
  return limits.reduce((score, { maximum }) => Math.min(score, maximum), subtotal);
}

function scanLimits(state: ScanStatus['state'], unknownChecks: boolean): SecurityScoreLimit[] {
  const limits: SecurityScoreLimit[] = [];

  if (state === 'partial') {
    limits.push(limit('partial-scan'));
  }

  if (unknownChecks) {
    limits.push(limit('scan-checks-unknown'));
  }

  return limits;
}

export function calculateSecurityScore(
  status: ScanStatus,
  options: SecurityScoreOptions,
): SecurityScoreResult {
  const snapshot = scanCheckSnapshot(status);
  const canScore = status.state === 'completed' || status.state === 'partial';
  const checks: SecurityScoreCheck[] = [];
  const limits = scanLimits(status.state, canScore && !snapshot.known);
  let vulnerabilitySeverity: SeverityEvidence | null = null;
  let refreshAt = Infinity;

  for (const check of CHECK_ORDER) {
    const evidence = readEvidence(check, snapshot, status);
    const assessment = assessCheck(check, evidence, options, canScore);

    checks.push(assessment.contribution);
    limits.push(...assessment.limits);
    refreshAt = earliestChange(refreshAt, assessment.refreshAt);

    vulnerabilitySeverity = assessment.severity ?? vulnerabilitySeverity;
  }

  const subtotal = checks.reduce((sum, item) => sum + item.points, 0);
  const hasEvidence = checks.some((item) => item.count !== null);
  const score = canScore && hasEvidence ? finalScore(subtotal, limits) : null;

  return {
    version: SECURITY_SCORE_VERSION,
    state: scoreState(status.state, score),
    score,
    subtotal,
    checks,
    limits,
    vulnerabilitySeverity,
    refreshAt: Number.isFinite(refreshAt) ? refreshAt : null,
  };
}
