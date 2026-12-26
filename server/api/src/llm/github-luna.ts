import {
  GITHUB_FULL_SUMMARY_SELECTOR,
  githubFullSummaryConsentVersion,
  githubSummaryConsentVersion,
} from './github-summary-context.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { QuotaSnapshot } from './quota-ledger.js';
import type { ReportContext } from './report-contract.js';
import type { SummaryResponse } from './summary-result-cache.js';

export const GITHUB_LUNA_LIFETIME_LIMIT = 5_000_000;

export type GitHubLunaContext = {
  scanId: string;
  findingId: string;
  reportVersion: string;
  policyVersion: string | null;
  estimateMicros: number | null;
  remainingMicros: number | null;
  admission: 'unavailable' | 'fits' | 'insufficient' | 'policy_fault' | 'already-sent';
  explanation: string[] | null;
  citations?: string[][] | null;
  findingCount?: number | null;
  selection?: { totalFindings: number; selectedFindings: number; omittedFindings: number } | null;
};
type Target = Pick<GitHubLunaContext, 'scanId' | 'findingId' | 'reportVersion'>;

export function isLuna(policy: ProviderRuntimeSnapshot | null): policy is ProviderRuntimeSnapshot {
  return (
    !!policy &&
    'provider' in policy.summaryPolicy &&
    policy.summaryPolicy.provider === 'ModuleAPI' &&
    policy.summaryPolicy.policy.model === 'gpt-6-luna'
  );
}

export function lunaConsentVersion(version: string, findingId: string) {
  return findingId === GITHUB_FULL_SUMMARY_SELECTOR
    ? githubFullSummaryConsentVersion(version)
    : githubSummaryConsentVersion(version);
}

export function selectionCounts(selection: ReportContext['contextSelection']) {
  return selection === undefined
    ? null
    : {
        totalFindings: selection.totalFindings,
        selectedFindings: selection.selectedFindings,
        omittedFindings: selection.omittedFindings,
      };
}

// Without a matching runtime there is no policy under which to disclose stored output.
export function unavailableLunaContext(target: Target, report: ReportContext): GitHubLunaContext {
  return {
    ...target,
    policyVersion: null,
    estimateMicros: null,
    remainingMicros: null,
    admission: 'unavailable',
    explanation: null,
    ...(target.findingId === GITHUB_FULL_SUMMARY_SELECTOR
      ? { findingCount: report.findingCount, selection: null }
      : {}),
  };
}

type Estimate = {
  costMicros: number;
  snapshot: QuotaSnapshot;
  alreadySent: boolean | undefined;
  selection: ReturnType<typeof selectionCounts>;
};

function admissionFor({ snapshot, alreadySent }: Estimate): GitHubLunaContext['admission'] {
  if (snapshot.lifetimeBudget?.limitMicros !== GITHUB_LUNA_LIFETIME_LIMIT) {
    return 'unavailable';
  }

  return alreadySent ? 'already-sent' : snapshot.admission.status;
}

// A policy-bound stored explanation is still readable if the new selection cannot fit.
export function lunaContextView(
  target: Target,
  report: ReportContext,
  policy: ProviderRuntimeSnapshot,
  stored: SummaryResponse | undefined,
) {
  const fullReport = target.findingId === GITHUB_FULL_SUMMARY_SELECTOR;
  const policyVersion = lunaConsentVersion(policy.version, target.findingId);
  const citations = stored?.hypotheses.map((item) => item.citations) ?? null;

  return (estimate?: Estimate): GitHubLunaContext => {
    const base = {
      ...target,
      policyVersion,
      estimateMicros: estimate ? estimate.costMicros : null,
      remainingMicros: estimate?.snapshot.lifetimeBudget?.remainingMicros ?? null,
      admission: estimate ? admissionFor(estimate) : ('unavailable' as const),
      explanation: stored?.hypotheses.map((item) => item.text) ?? null,
    };

    if (!fullReport) {
      return base;
    }

    const findingCount = report.findingCount;
    const selection = estimate ? estimate.selection : selectionCounts(stored?.contextSelection);

    return estimate
      ? { ...base, citations, findingCount, selection }
      : { ...base, findingCount, selection, citations };
  };
}
