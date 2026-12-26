import { MODULEAPI_COST_BASIS } from './moduleapi-cost-basis.js';
import { checkedModuleApiPolicy, type ModuleApiPolicy } from './moduleapi-policy.js';
import { checkedModuleApiPrepared, type ModuleApiPrepared } from './moduleapi-prepared-request.js';
import {
  checkedModuleApiUsage,
  estimateModuleApiCost,
  moduleApiReserve,
  type ModuleApiUsage,
} from './moduleapi-usage.js';
import { createAccountingRegistry, type BoundReservation } from './paid-accounting.js';
import type { QuotaPolicy } from './quota-policy.js';
import type { QuotaBindings, QuotaLedger } from './quota-ledger.js';

export const MODULEAPI_ACCOUNTING_CONTRACT = 'moduleapi-quota-estimate-v1';
export const MODULEAPI_BILLING = 'estimate-only-effective-tariff-not-verified';
export { MODULEAPI_COST_BASIS };

const registry = createAccountingRegistry(
  { contract: MODULEAPI_ACCOUNTING_CONTRACT, billing: MODULEAPI_BILLING, costBasis: MODULEAPI_COST_BASIS },
  {
    checkPolicy: checkedModuleApiPolicy,
    checkRequest: checkedModuleApiPrepared,
    estimate: estimateModuleApiCost,
    reserve: moduleApiReserve,
    limit: (provider) => ({ monetaryLimit: provider.monetaryLimit }),
  },
);
export type ModuleApiAccountingPolicy = NonNullable<ReturnType<typeof registry.approve>>;
export type ModuleApiQuotaContext = ReturnType<typeof registry.createContext>;

// This estimates configured rates only. The effective tariff, fees and token
// conversion are unverified. Authorization and consent still belong to the caller.
export function createModuleApiAccountingPolicy(
  config: unknown,
  provider: ModuleApiPolicy,
  quota: QuotaPolicy,
): ModuleApiAccountingPolicy | null {
  return registry.approve(config, provider, quota);
}

export function createModuleApiQuotaContext(
  binding: QuotaBindings,
  request: ModuleApiPrepared,
  provider: ModuleApiPolicy,
  approval: ModuleApiAccountingPolicy,
): ModuleApiQuotaContext {
  return registry.createContext(binding, request, provider, approval);
}

export function checkedModuleApiQuotaContext(context: ModuleApiQuotaContext) {
  return registry.checkContext(context);
}

export function checkedModuleApiQuotaUsage(context: ModuleApiQuotaContext, usage: ModuleApiUsage): void {
  const { provider } = checkedModuleApiQuotaContext(context);
  checkedModuleApiUsage(usage, context.reserve, provider);
}

export function bindModuleApiAccounting(
  ledger: QuotaLedger,
  id: string,
  context: ModuleApiQuotaContext,
): BoundReservation<ModuleApiUsage> {
  return registry.bind<ModuleApiUsage>(context, {
    assertReserved: () => ledger.assertModuleApiReserved(id, context),
    observe: (usage) => ledger.observeModuleApi(id, context, usage),
    dispatch: () => ledger.dispatchModuleApi(id, context),
    dispatchGuarded: (beforeSend, send) => ledger.dispatchModuleApiGuarded(id, context, beforeSend, send),
    release: () => ledger.releaseModuleApi(id, context),
  });
}
