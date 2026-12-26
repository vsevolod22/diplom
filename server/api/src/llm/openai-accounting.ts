import { OPENAI_BILLING, OPENAI_COST_BASIS } from './openai-cost-basis.js';
import { checkedOpenAiPolicy, type OpenAiPolicy } from './openai-policy.js';
import { checkedOpenAiPrepared, type OpenAiPrepared } from './openai-prepared-request.js';
import { checkedOpenAiUsage, estimateOpenAiCost, openAiReserve, type OpenAiUsage } from './openai-usage.js';
import { createAccountingRegistry, type BoundReservation } from './paid-accounting.js';
import type { QuotaPolicy } from './quota-policy.js';
import type { QuotaBindings, QuotaLedger } from './quota-ledger.js';

export const OPENAI_ACCOUNTING_CONTRACT = 'openai-quota-estimate-v1';
export { OPENAI_COST_BASIS };

const registry = createAccountingRegistry(
  { contract: OPENAI_ACCOUNTING_CONTRACT, billing: OPENAI_BILLING, costBasis: OPENAI_COST_BASIS },
  {
    checkPolicy: checkedOpenAiPolicy,
    checkRequest: checkedOpenAiPrepared,
    estimate: estimateOpenAiCost,
    reserve: openAiReserve,
    // Legacy capped approvals omit this key from the serialized policy and version.
    limit({ monetaryLimit }, quota) {
      return monetaryLimit !== undefined || quota?.monetaryLimit !== undefined ? { monetaryLimit } : {};
    },
  },
);
export type OpenAiAccountingPolicy = NonNullable<ReturnType<typeof registry.approve>>;
export type OpenAiQuotaContext = ReturnType<typeof registry.createContext>;

// Server composition approval only. The caller still owns authorization, consent
// and fresh report checks. Fees, tools, audio and prediction are excluded.
export function createOpenAiAccountingPolicy(
  config: unknown,
  provider: OpenAiPolicy,
  quota: QuotaPolicy,
): OpenAiAccountingPolicy | null {
  return registry.approve(config, provider, quota);
}

export function createOpenAiQuotaContext(
  binding: QuotaBindings,
  request: OpenAiPrepared,
  provider: OpenAiPolicy,
  approval: OpenAiAccountingPolicy,
): OpenAiQuotaContext {
  return registry.createContext(binding, request, provider, approval);
}

export function checkedOpenAiQuotaContext(context: OpenAiQuotaContext) {
  return registry.checkContext(context);
}

export function checkedOpenAiQuotaUsage(context: OpenAiQuotaContext, usage: OpenAiUsage): void {
  const { provider } = checkedOpenAiQuotaContext(context);
  checkedOpenAiUsage(usage, context.reserve, provider);
}

export function bindOpenAiAccounting(
  ledger: QuotaLedger,
  id: string,
  context: OpenAiQuotaContext,
): BoundReservation<OpenAiUsage> {
  return registry.bind<OpenAiUsage>(context, {
    assertReserved: () => ledger.assertOpenAiReserved(id, context),
    observe: (usage) => ledger.observeOpenAi(id, context, usage),
    dispatch: () => ledger.dispatchOpenAi(id, context),
    dispatchGuarded: (beforeSend, send) => ledger.dispatchOpenAiGuarded(id, context, beforeSend, send),
    release: () => ledger.releaseOpenAi(id, context),
  });
}
