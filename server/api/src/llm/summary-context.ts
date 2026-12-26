import { ConflictException } from '@nestjs/common';
import type { ReportContext, SafeFinding } from './report-contract.js';
import type { LlmPolicy } from './policy.js';
import { prepareSummary } from './prepared-request.js';

export const mandatoryFinding = (f: SafeFinding) =>
  ['CRITICAL', 'UNKNOWN'].includes(f.severity) ||
  (Array.isArray(f.assessments) &&
    f.assessments.some((a) => a && typeof a === 'object' && 'severity' in a && a.severity === 'CRITICAL'));
export const SUMMARY_OPTIONAL_FINDINGS = 8;
// A whole GitHub source report can contain hundreds of advisories. Provider
// byte/token admission alone is not enough: generation latency and output keep
// an unsafe upper bound. Keep the complete report as the authoritative input,
// but never send more than this many findings to one paid summary request.
export const SOURCE_ALL_FINDINGS_LIMIT = 60;
export const SOURCE_ALL_SELECTION_STRATEGY = 'all-static-and-critical-then-severity';
const priority: Readonly<Record<string, number>> = { HIGH: 3, MEDIUM: 2, LOW: 1 };
export const compareFindings = (a: SafeFinding, b: SafeFinding) =>
  (priority[b.severity] ?? 0) - (priority[a.severity] ?? 0) || a.findingId.localeCompare(b.findingId);

// A whole-source report may exceed the fixed provider input budget. Secrets and
// configuration findings and every critical/unknown advisory stay mandatory;
// lower-severity advisories form a deterministic severity-ranked prefix.
export function sourceAllSelection(report: ReportContext) {
  const required = report.findings.filter((f) => f.check !== 'vuln' || mandatoryFinding(f));
  const optional = report.findings
    .filter((f) => f.check === 'vuln' && !mandatoryFinding(f))
    .sort(compareFindings);

  return { required, optional };
}

// Only the explicitly composed public report uses bounded selection. Legacy summary
// continues to require all evidence. Whole counts/coverage never describe the subset.
export function selectSummaryReport(
  report: ReportContext,
  policy: LlmPolicy,
  inputCeiling: number,
): ReportContext {
  if (!report.profile && report.sourceSelection !== 'all') {
    return report;
  }

  return selectPreparedSummary(report, policy.findings, inputCeiling, (candidate) =>
    prepareSummary(candidate, policy),
  ).report;
}

export function selectPreparedSummary<T extends { reserve: { input: number } }>(
  report: ReportContext,
  maxFindings: number,
  inputCeiling: number,
  prepare: (report: ReportContext) => T,
): { report: ReportContext; prepared: T } {
  if (report.sourceSelection === 'all') {
    return selectSourceAllSummary(report, maxFindings, inputCeiling, prepare);
  }

  if (!report.profile) {
    try {
      const prepared = prepare(report);

      if (report.findings.length <= maxFindings && prepared.reserve.input <= inputCeiling) {
        return { report, prepared };
      }
    } catch {
      /* Legacy reports require all evidence. */
    }
    throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
  }

  const required = report.findings.filter(mandatoryFinding);
  const optional = report.findings.filter((f) => !mandatoryFinding(f)).sort(compareFindings);
  // A focused remediation report does not need dozens of optional findings.
  // Keep every critical/unknown finding, then a small severity-ranked sample;
  // whole counts and explicit omissions still describe the complete scan.
  for (
    let n = Math.min(SUMMARY_OPTIONAL_FINDINGS, optional.length, maxFindings - required.length);
    n >= 0;
    n--
  ) {
    const findings = [...required, ...optional.slice(0, n)].sort((a, b) =>
      a.findingId.localeCompare(b.findingId),
    );

    if (!findings.length) {
      break;
    }

    const selected: ReportContext = {
      ...report,
      findings,
      contextSelection: {
        totalFindings: report.findingCount,
        selectedFindings: findings.length,
        omittedFindings: report.findingCount - findings.length,
        strategy: 'all-critical-and-unknown-then-severity',
        selectedFindingIds: findings.map((f) => f.findingId),
      },
    };
    try {
      const prepared = prepare(selected);

      if (prepared.reserve.input <= inputCeiling) {
        return { report: selected, prepared };
      }
    } catch {
      /* Drop optional findings only. */
    }
  }
  throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
}

function selectSourceAllSummary<T extends { reserve: { input: number } }>(
  report: ReportContext,
  maxFindings: number,
  inputCeiling: number,
  prepare: (report: ReportContext) => T,
): { report: ReportContext; prepared: T } {
  const { required, optional } = sourceAllSelection(report);
  const limit = Math.min(maxFindings, SOURCE_ALL_FINDINGS_LIMIT);

  // Mandatory evidence is never silently dropped. If it alone exceeds the
  // fixed source-report context bound, refuse before any paid dispatch.
  if (!report.findings.length || required.length > limit) {
    throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
  }

  const candidate = (count: number) => {
    const findings = [...required, ...optional.slice(0, count)].sort((a, b) =>
      a.findingId.localeCompare(b.findingId),
    );
    const selected: ReportContext = {
      ...report,
      findings,
      contextSelection: {
        totalFindings: report.findingCount,
        selectedFindings: findings.length,
        omittedFindings: report.findingCount - findings.length,
        strategy: SOURCE_ALL_SELECTION_STRATEGY,
        selectedFindingIds: findings.map((f) => f.findingId),
      },
    };
    try {
      const prepared = prepare(selected);

      return prepared.reserve.input <= inputCeiling ? { report: selected, prepared } : undefined;
    } catch {
      return undefined;
    }
  };
  // Preparation size is monotone in the optional prefix. Test the mandatory core
  // first, then binary-search the largest prefix that fits the fixed byte budget.
  let best = candidate(0);

  if (!best) {
    throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
  }

  let low = 1,
    high = Math.min(optional.length, limit - required.length);
  while (low <= high) {
    const middle = Math.floor((low + high) / 2),
      next = candidate(middle);

    if (next) {
      best = next;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return best;
}
