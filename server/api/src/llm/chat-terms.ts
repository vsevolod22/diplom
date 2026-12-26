import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import { GITHUB_FULL_CHAT_INSTRUCTION } from './github-summary-context.js';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  hashValue,
  reportBinding,
  type HistoryHead,
} from './history-contract.js';
import { estimateModuleApiCost } from './moduleapi-usage.js';
import { estimateOpenAiCost } from './openai-usage.js';
import { CHAT_SENT_DATA, PUBLIC_CHAT_SENT_DATA, CHAT_LOCAL_RETENTION } from './provider-browser-contract.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { ReportContext } from './report-contract.js';
import { profileCounts } from './report-presentation.js';
import { object } from './response.js';

// Object construction order isn't part of the terms; arrays retain their wire order.
function canonicalDisclosure(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalDisclosure);
  }

  if (!object(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, canonicalDisclosure(value[key])]),
  );
}

function publicChatTerms(
  policy: ProviderRuntimeSnapshot,
  report: Pick<ReportContext, 'profile' | 'scope'>,
  github: boolean,
) {
  const disclosure = {
    ...policy.disclosure(report),
    sentData: PUBLIC_CHAT_SENT_DATA,
    localRetention: CHAT_LOCAL_RETENTION,
  };
  const policyVersion = hashValue([
    'public-chat-disclosure-v1',
    policy.chatVersion,
    canonicalDisclosure(disclosure),
    ...(github ? [GITHUB_FULL_CHAT_INSTRUCTION] : []),
  ]);

  return { policyVersion, disclosure };
}

// Only an exact match to the currently published terms can identify a saved grant.
export function chatConsentSource(policy: ProviderRuntimeSnapshot | null, version: string) {
  if (!policy?.chatEnabled) {
    return;
  }

  if (
    policy.provider === 'ModuleAPI' &&
    publicChatTerms(policy, { scope: GITHUB_SCAN_SCOPE }, true).policyVersion === version
  ) {
    return 'github';
  }

  if (
    publicChatTerms(policy, { profile: PUBLIC_IMAGE_PROFILE }, false).policyVersion === version ||
    publicChatTerms(policy, {}, false).policyVersion === version
  ) {
    return 'docker';
  }
}

export function chatTerms(
  policy: ProviderRuntimeSnapshot,
  report: ReportContext,
  requiresSavedConsent: boolean,
  namespace?: string,
) {
  if (requiresSavedConsent) {
    return publicChatTerms(policy, report, namespace === SOURCE_HISTORY_NAMESPACE);
  }

  return {
    policyVersion: policy.chatVersion,
    disclosure: {
      ...policy.disclosure(report),
      sentData: CHAT_SENT_DATA,
      localRetention: CHAT_LOCAL_RETENTION,
    },
  };
}

// Bound one request at the configured token ceilings, independently of account balances.
function chatCostCeilingMicros(policy: ProviderRuntimeSnapshot): number | null {
  if (policy.provider === 'OpenRouter') {
    return 0;
  }

  try {
    const summary = policy.summaryPolicy;

    if (!('policy' in summary)) {
      return null;
    }

    const { inputTokens, outputTokens } = summary.policy;
    let cost: number;

    if (summary.provider === 'ModuleAPI') {
      cost = estimateModuleApiCost(inputTokens, outputTokens, summary.policy);
    } else if (summary.provider === 'OpenAI') {
      cost = estimateOpenAiCost(inputTokens, outputTokens, summary.policy);
    } else {
      return null;
    }

    const budget = summary.policy.requestBudgetMicros;

    return budget !== null && cost > budget ? budget : cost;
  } catch {
    return null;
  }
}

export function chatContext(
  report: ReportContext,
  head: HistoryHead,
  policy: ProviderRuntimeSnapshot | null,
  requiresSavedConsent: boolean,
  namespace?: string,
) {
  const terms =
    policy?.chatEnabled && (namespace !== SOURCE_HISTORY_NAMESPACE || policy.provider === 'ModuleAPI')
      ? chatTerms(policy, report, requiresSavedConsent, namespace)
      : null;
  const costCeiling =
    terms && policy && policy.provider !== 'OpenRouter' ? chatCostCeilingMicros(policy) : undefined;

  return {
    value: {
      ...reportBinding(report),
      epoch: head.epoch,
      revision: head.revision,
      enabled: !!terms,
      policyVersion: terms?.policyVersion ?? null,
      ...(requiresSavedConsent ? { requiresSavedConsent: true } : {}),
      disclosure: terms?.disclosure ?? null,
      ...(costCeiling === undefined ? {} : { requestCostCeilingMicros: costCeiling }),
      limits: { questionBytes: HISTORY.questionBytes, bodyBytes: HISTORY.bodyBytes },
      deliveryMode: 'completed-response',
      pending: !!head.pending,
      ...(report.profile ? profileCounts(report) : {}),
    },
    publicPolicyVersion: requiresSavedConsent ? terms?.policyVersion : undefined,
  };
}
