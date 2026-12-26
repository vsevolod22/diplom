import { ServiceUnavailableException } from '@nestjs/common';
import { exact } from './response.js';
import { openAiResponseFormat } from './openai-response-contract.js';
import { CHAT_SOURCE_BUDGET } from './chat-source-budget.js';
import {
  LIMIT_FIELDS,
  POLICY_FIELDS,
  policyHash,
  validPaidLimits,
  validPaidPromptText,
  type PaidLimits,
  type PaidPrompts,
} from './paid-policy.js';

// Candidate snapshot from the coordinator-supplied model docs; not activation approval.
export const OPENAI_MODEL = 'gpt-5.4-mini-2026-03-17';
export const OPENAI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';
export type OpenAiPrompts = PaidPrompts;
export type OpenAiSettings = Readonly<
  {
    enabled: true;
    model: typeof OPENAI_MODEL;
    revision: string;
    routingApproved: true;
    retention: 'no-training';
  } & PaidLimits &
    (
      | { monetaryLimit?: 'capped'; requestBudgetMicros: number }
      | { monetaryLimit: 'uncapped'; requestBudgetMicros: null }
    )
>;
export type CappedOpenAiPolicy = OpenAiPolicy & { monetaryLimit?: 'capped'; requestBudgetMicros: number };
export type OpenAiPolicy = OpenAiSettings & Readonly<{ provider: 'OpenAI'; version: string }>;
const policies = new WeakMap<OpenAiPolicy, OpenAiPrompts>();
export const openAiConfigurationError = () =>
  new ServiceUnavailableException({ errorCode: 'LLM_CONFIGURATION_UNAVAILABLE' });

// Trusted composition only, never bind these arguments to an HTTP request. No env,
// model, price, prompt or credential defaults. Retention approval is not ZDR proof.
export function createOpenAiPolicy<T extends { requestBudgetMicros: number; monetaryLimit?: 'capped' }>(
  config: T,
  prompts: OpenAiPrompts,
): CappedOpenAiPolicy | null;
export function createOpenAiPolicy(config: unknown, prompts: OpenAiPrompts): OpenAiPolicy | null;
export function createOpenAiPolicy(config: unknown, prompts: OpenAiPrompts): OpenAiPolicy | null {
  try {
    const keys = [...POLICY_FIELDS, ...LIMIT_FIELDS];

    if (config && typeof config === 'object' && Object.hasOwn(config, 'monetaryLimit')) {
      keys.push('monetaryLimit');
    }

    if (
      !exact(config, keys) ||
      (config.monetaryLimit !== undefined &&
        config.monetaryLimit !== 'capped' &&
        config.monetaryLimit !== 'uncapped') ||
      (Object.hasOwn(config, 'monetaryLimit') && config.monetaryLimit === undefined) ||
      config.enabled !== true ||
      config.model !== OPENAI_MODEL ||
      config.routingApproved !== true ||
      config.retention !== 'no-training' ||
      typeof config.revision !== 'string' ||
      !/^[A-Za-z0-9._-]{1,80}$/.test(config.revision) ||
      !validPaidLimits(config) ||
      !exact(prompts, ['summary', 'chat']) ||
      !validPaidPromptText(prompts)
    ) {
      return null;
    }

    // Explicit null is legal ONLY with uncapped; neither a missing budget nor 0
    // grants permission. Preserve legacy capped serialization/version verbatim.
    const money =
      config.monetaryLimit === 'uncapped'
        ? { monetaryLimit: 'uncapped' as const, requestBudgetMicros: null }
        : {
            ...(config.monetaryLimit === 'capped' ? { monetaryLimit: 'capped' as const } : {}),
            requestBudgetMicros: config.requestBudgetMicros as number,
          };
    const settings: OpenAiSettings = {
      enabled: true,
      model: OPENAI_MODEL,
      revision: config.revision,
      routingApproved: true,
      retention: 'no-training',
      inputPriceMicrosPerMillion: config.inputPriceMicrosPerMillion,
      outputPriceMicrosPerMillion: config.outputPriceMicrosPerMillion,
      ...money,
      timeoutMs: config.timeoutMs,
      requestBytes: config.requestBytes,
      responseBytes: config.responseBytes,
      inputTokens: config.inputTokens,
      outputTokens: config.outputTokens,
      findings: config.findings,
    };
    const frozenPrompts = Object.freeze({ summary: prompts.summary, chat: prompts.chat });
    const version = policyHash(
      JSON.stringify({
        contract: 'openai-offline-core-v2',
        accounting: 'configured-rates-ceil-micros-v1',
        provider: 'OpenAI',
        endpoint: OPENAI_ENDPOINT,
        ...settings,
        chatSources: CHAT_SOURCE_BUDGET,
        prompts: { summary: policyHash(frozenPrompts.summary), chat: policyHash(frozenPrompts.chat) },
        responseFormats: { summary: openAiResponseFormat('summary'), chat: openAiResponseFormat('chat') },
      }),
    );
    const policy = Object.freeze({ ...settings, provider: 'OpenAI' as const, version });
    policies.set(policy, frozenPrompts);

    return policy;
  } catch {
    return null;
  }
}

export function checkedOpenAiPolicy(policy: OpenAiPolicy): OpenAiPrompts {
  const prompts = policies.get(policy);

  if (!prompts) {
    throw openAiConfigurationError();
  }

  return prompts;
}
