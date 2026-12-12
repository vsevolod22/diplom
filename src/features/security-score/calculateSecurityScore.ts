import { isActiveScanState } from '@/features/scan-status/state';
import { scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanCheck, ScanOutcome, ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';
import { checkFreshness, dbFreshness, type FreshnessIssue } from './scoreFreshness';

export const SECURITY_SCORE_VERSION = '1.0';

const CHECK_WEIGHTS = { vuln: 45, secret: 25, config: 20, sbom: 10 } as const;
const CHECK_ORDER = ['vuln', 'secret', 'config', 'sbom'] as const;
export const VULNERABILITY_WEIGHTS = { CRITICAL: 20, HIGH: 12, MEDIUM: 4, LOW: 1, UNKNOWN: 20 } as const;
export const SECRET_SIGNAL_WEIGHT = 8;
export const CONFIG_FINDING_WEIGHT = 12;

export type VulnerabilitySeverityCounts = Readonly<Record<VulnFinding['severity'], number>>;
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
  vulnerabilitySeverity: {
    basis: 'complete' | 'total-only';
    counts: VulnerabilitySeverityCounts;
  } | null;
  /** Next scheduled model change due to evidence aging, if any. */
  refreshAt: number | null;
};

function validCount(count: number | null | undefined): count is number {
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0;
}

const severityOrder = Object.keys(VULNERABILITY_WEIGHTS) as (keyof VulnerabilitySeverityCounts)[];

function vulnerabilitySeverity(
  total: number,
  counts: VulnerabilitySeverityCounts | undefined,
): NonNullable<SecurityScoreResult['vulnerabilitySeverity']> {
  if (
    counts &&
    severityOrder.every((severity) => validCount(counts[severity])) &&
    severityOrder.reduce((sum, severity) => sum + counts[severity], 0) === total
  ) {
    return { basis: 'complete', counts: { ...counts } };
  }
  return {
    basis: total === 0 ? 'complete' : 'total-only',
    counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: total },
  };
}

function completeConfig(status: ScanStatus, count: number): boolean {
  const report = status.config;
  return (
    report?.config.outcome === 'checked' &&
    report.rules[0].outcome === 'checked' &&
    report.completedRuleIds[0] === 'IMGCFG_USER_ROOT' &&
    report.findings.length === count
  );
}

export function calculateSecurityScore(
  status: ScanStatus,
  options: SecurityScoreOptions,
): SecurityScoreResult {
  const snapshot = scanCheckSnapshot(status);
  const active = isActiveScanState(status.state);
  const canScore = status.state === 'completed' || status.state === 'partial';
  const limits: SecurityScoreLimit[] = [];
  let severity: SecurityScoreResult['vulnerabilitySeverity'] = null;
  let refreshAt = Infinity;

  function limit(reason: LimitReason, check?: ScanCheck) {
    limits.push({ reason, maximum: LIMITS[reason], ...(check ? { check } : {}) });
  }

  function applyFreshness(freshness: ReturnType<typeof checkFreshness>, check: ScanCheck) {
    if (freshness.issue) limit(freshness.issue, check);
    if (freshness.nextChangeAt !== undefined) refreshAt = Math.min(refreshAt, freshness.nextChangeAt);
  }

  if (status.state === 'partial') limit('partial-scan');
  if (canScore && !snapshot.known) limit('scan-checks-unknown');

  const checks = CHECK_ORDER.map((check): SecurityScoreCheck => {
    const weight = CHECK_WEIGHTS[check];
    const empty = { check, weight, deduction: 0, points: 0, count: null };
    const entry = snapshot.entries.find((item) => item.check === check);
    if (!entry) {
      return { ...empty, outcome: snapshot.requested.length > 0 ? 'not-requested' : 'unknown' };
    }
    if (active) return { ...empty, outcome: 'pending' };
    if (entry.outcome !== 'checked') return { ...empty, outcome: entry.outcome ?? 'unknown' };
    const result = entry.result;
    const count = check === 'sbom' ? result?.componentCount : result?.findingCount;
    if (
      result?.coverage !== 'image' ||
      result.errorCode != null ||
      result.reason !== undefined ||
      !validCount(count) ||
      (check === 'sbom' && count === 0) ||
      (check === 'config' && !completeConfig(status, count))
    ) {
      return { ...empty, outcome: 'incomplete' };
    }

    if (!canScore) return { ...empty, outcome: 'checked', count };
    if (check !== 'config') applyFreshness(checkFreshness(result.checkedAt, options.asOf), check);

    let penalty = 0;
    if (check === 'vuln') {
      if (result.os?.outcome !== 'checked') limit('os-coverage-incomplete', check);
      if (result.node?.outcome !== 'checked') limit('node-coverage-incomplete', check);
      applyFreshness(dbFreshness(result, options.asOf), check);

      severity = vulnerabilitySeverity(count, options.vulnerabilitySeverityCounts);
      const { counts } = severity;
      penalty = severityOrder.reduce((sum, level) => sum + counts[level] * VULNERABILITY_WEIGHTS[level], 0);
      const criticalOrUnknown = counts.CRITICAL + counts.UNKNOWN;
      if (criticalOrUnknown >= 3) limit('multiple-critical-or-unknown-vulnerabilities', check);
      else if (criticalOrUnknown > 0) limit('critical-or-unknown-vulnerability', check);
      if (counts.HIGH > 0) limit('high-vulnerability', check);
    } else if (check === 'secret') {
      penalty = count * SECRET_SIGNAL_WEIGHT;
      if (count > 0) limit('possible-secrets', check);
    } else if (check === 'config') {
      penalty = count * CONFIG_FINDING_WEIGHT;
    }

    const deduction = Math.min(weight, penalty);
    return { check, outcome: 'checked', count, weight, deduction, points: weight - deduction };
  });

  const subtotal = checks.reduce((sum, item) => sum + item.points, 0);
  const hasEvidence = checks.some((item) => item.count !== null);
  const score = canScore && hasEvidence ? Math.min(subtotal, ...limits.map((item) => item.maximum)) : null;
  return {
    version: SECURITY_SCORE_VERSION,
    state: score !== null ? 'scored' : active ? 'pending' : 'unavailable',
    score,
    subtotal,
    checks,
    limits,
    vulnerabilitySeverity: severity,
    refreshAt: Number.isFinite(refreshAt) ? refreshAt : null,
  };
}
