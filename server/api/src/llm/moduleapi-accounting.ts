import { checkedModuleApiBinding, type ModuleApiQuotaContext } from './moduleapi-quota-context.js';
import type { ModuleApiUsage } from './moduleapi-usage.js';
import type { BoundReservation } from './paid-accounting.js';
import type { QuotaLedger } from './quota-ledger.js';

export {
  MODULEAPI_ACCOUNTING_CONTRACT,
  MODULEAPI_BILLING,
  MODULEAPI_COST_BASIS,
  checkedModuleApiQuotaContext,
  checkedModuleApiQuotaUsage,
  createModuleApiAccountingPolicy,
  createModuleApiQuotaContext,
  type ModuleApiAccountingPolicy,
  type ModuleApiQuotaContext,
} from './moduleapi-quota-context.js';

export function bindModuleApiAccounting(
  ledger: QuotaLedger,
  id: string,
  context: ModuleApiQuotaContext,
): BoundReservation<ModuleApiUsage> {
  const matches = checkedModuleApiBinding(context);
  const accounting: BoundReservation<ModuleApiUsage>['accounting'] = Object.freeze({
    assertReserved: (binding) => matches(binding) && ledger.assertModuleApiReserved(id, context),
    observe: (binding, usage) => matches(binding) && ledger.observeModuleApi(id, context, usage),
  });

  return Object.freeze({
    accounting,
    dispatch: (binding) => matches(binding) && ledger.dispatchModuleApi(id, context),
    dispatchGuarded: (binding, beforeSend, send) =>
      matches(binding) && ledger.dispatchModuleApiGuarded(id, context, beforeSend, send),
    release: () => ledger.releaseModuleApi(id, context),
  });
}
