import {
  createModuleApiPolicy,
  isModuleApiModel,
  type ModuleApiPolicy,
  type ModuleApiPrompts,
} from './moduleapi-policy.js';
import { moduleApiKeyEnvironmentReady, type ModuleApiEnvironment } from './moduleapi-key-environment.js';
import { paidEnvironmentLimits, validAccountingRevision } from './paid-environment.js';

export type ModuleApiServerConfiguration = Readonly<{
  policy: ModuleApiPolicy;
  maxConcurrent: number;
  // Explicit and independent from the provider revision; no inherited approval.
  accountingRevision: string;
  // Composition must bind these to the existing durable user/scan windows.
  // Null means explicitly uncapped, not zero cost or disabled usage accounting.
  // Merely parsing limits does not enforce a budget or authorize dispatch.
  spending: Readonly<{ userBudgetMicros: number | null; scanBudgetMicros: number | null }>;
}>;

// No implicit prices, monetary budgets, prompts, approval or model selection.
// This parses server config only: it never reads the key, creates a provider or dials.
export function readModuleApiEnvironment(
  prompts: ModuleApiPrompts,
  env: ModuleApiEnvironment = process.env,
): ModuleApiServerConfiguration | null {
  try {
    if (env.MODULEAPI_ENABLED !== 'true') {
      return null;
    }

    const model = env.MODULEAPI_MODEL;

    if (
      !isModuleApiModel(model) ||
      env.MODULEAPI_ROUTING_APPROVED !== 'true' ||
      env.MODULEAPI_RETENTION !== 'unknown'
    ) {
      return null;
    }

    const monetaryLimit = env.MODULEAPI_MONETARY_LIMIT;

    if (monetaryLimit !== 'capped' && monetaryLimit !== 'uncapped') {
      return null;
    }

    const accountingRevision = env.MODULEAPI_ACCOUNTING_REVISION;

    if (!validAccountingRevision(accountingRevision)) {
      return null;
    }

    const limits = paidEnvironmentLimits(env, 'MODULEAPI', 'Invalid ModuleAPI configuration');
    const budgets = limits.budgets(monetaryLimit);

    if (!budgets) {
      return null;
    }

    const { requestBudgetMicros, userBudgetMicros, scanBudgetMicros } = budgets;
    const policy = createModuleApiPolicy(
      {
        enabled: true,
        model,
        revision: env.MODULEAPI_POLICY_REVISION,
        routingApproved: true,
        retention: 'unknown',
        inputPriceMicrosPerMillion: limits.positive('INPUT_PRICE_MICROS_PER_MILLION'),
        outputPriceMicrosPerMillion: limits.positive('OUTPUT_PRICE_MICROS_PER_MILLION'),
        monetaryLimit,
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
      accountingRevision,
      spending: Object.freeze({ userBudgetMicros, scanBudgetMicros }),
    });
  } catch {
    return null;
  }
}

// Configuration readiness only, not runtime consent/admission or live qualification.
export function moduleApiEnvironmentReadiness(
  prompts: ModuleApiPrompts,
  env: ModuleApiEnvironment = process.env,
): 'disabled' | 'configuration-unavailable' | 'configured-not-activated' {
  try {
    if (env.MODULEAPI_ENABLED !== 'true') {
      return 'disabled';
    }

    return readModuleApiEnvironment(prompts, env) && moduleApiKeyEnvironmentReady(env)
      ? 'configured-not-activated'
      : 'configuration-unavailable';
  } catch {
    return 'configuration-unavailable';
  }
}
