import { createOpenAiPolicy, OPENAI_MODEL, type OpenAiPolicy, type OpenAiPrompts } from './openai-policy.js';
import { openAiKeyEnvironmentReady, type OpenAiEnvironment } from './openai-key-environment.js';
import { paidEnvironmentLimits, validAccountingRevision } from './paid-environment.js';

export type OpenAiServerConfiguration = Readonly<{
  policy: OpenAiPolicy;
  maxConcurrent: number;
  // Optional for legacy parsing only; runtime must require an explicit revision
  // before creating an accounting approval. Never inherit the provider revision.
  accountingRevision?: string;
  // Future composition must bind these to the existing durable user/scan windows.
  // Null means explicitly uncapped, not zero cost or disabled usage accounting.
  // Merely parsing limits does not enforce a budget or authorize dispatch.
  spending: Readonly<{ userBudgetMicros: number | null; scanBudgetMicros: number | null }>;
}>;

// No implicit prices, monetary budgets, prompts, approval or model selection.
// This parses server config only: it never reads the key, creates a provider or dials.
export function readOpenAiEnvironment(
  prompts: OpenAiPrompts,
  env: OpenAiEnvironment = process.env,
): OpenAiServerConfiguration | null {
  try {
    if (
      env.OPENAI_ENABLED !== 'true' ||
      env.OPENAI_MODEL !== OPENAI_MODEL ||
      env.OPENAI_ROUTING_APPROVED !== 'true' ||
      env.OPENAI_RETENTION !== 'no-training'
    ) {
      return null;
    }

    const monetaryLimit = env.OPENAI_MONETARY_LIMIT;

    if (monetaryLimit !== undefined && monetaryLimit !== 'capped' && monetaryLimit !== 'uncapped') {
      return null;
    }

    const accountingRevision = env.OPENAI_ACCOUNTING_REVISION;

    if (accountingRevision !== undefined && !validAccountingRevision(accountingRevision)) {
      return null;
    }

    const limits = paidEnvironmentLimits(env, 'OPENAI', 'Invalid OpenAI configuration');
    // Missing mode preserves the old capped policy/version only with all three
    // explicit positive budgets; it can never opt into uncapped operation.
    const budgets = limits.budgets(monetaryLimit ?? 'capped');

    if (!budgets) {
      return null;
    }

    const { requestBudgetMicros, userBudgetMicros, scanBudgetMicros } = budgets;
    const policy = createOpenAiPolicy(
      {
        enabled: true,
        model: OPENAI_MODEL,
        revision: env.OPENAI_POLICY_REVISION,
        routingApproved: true,
        retention: 'no-training',
        inputPriceMicrosPerMillion: limits.positive('INPUT_PRICE_MICROS_PER_MILLION'),
        outputPriceMicrosPerMillion: limits.positive('OUTPUT_PRICE_MICROS_PER_MILLION'),
        ...(monetaryLimit !== undefined ? { monetaryLimit } : {}),
        requestBudgetMicros,
        ...limits.policyLimits(),
      },
      prompts,
    );

    if (!policy) {
      return null;
    }

    return Object.freeze({
      policy,
      maxConcurrent: limits.positive('MAX_CONCURRENT', 8),
      ...(accountingRevision !== undefined ? { accountingRevision } : {}),
      spending: Object.freeze({ userBudgetMicros, scanBudgetMicros }),
    });
  } catch {
    return null;
  }
}

// Not operational readiness: runtime accounting/consent wiring is intentionally absent.
export function openAiEnvironmentReadiness(
  prompts: OpenAiPrompts,
  env: OpenAiEnvironment = process.env,
): 'disabled' | 'configuration-unavailable' | 'configured-not-activated' {
  try {
    if (env.OPENAI_ENABLED !== 'true') {
      return 'disabled';
    }

    return readOpenAiEnvironment(prompts, env) && openAiKeyEnvironmentReady(env)
      ? 'configured-not-activated'
      : 'configuration-unavailable';
  } catch {
    return 'configuration-unavailable';
  }
}
