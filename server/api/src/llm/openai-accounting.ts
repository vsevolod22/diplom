import { checkedOpenAiBinding, type OpenAiQuotaContext } from './openai-quota-context.js';
import type { OpenAiUsage } from './openai-usage.js';
import type { BoundReservation } from './paid-accounting.js';
import type { QuotaLedger } from './quota-ledger.js';

export {
  OPENAI_ACCOUNTING_CONTRACT,
  OPENAI_COST_BASIS,
  checkedOpenAiQuotaContext,
  checkedOpenAiQuotaUsage,
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  type OpenAiAccountingPolicy,
  type OpenAiQuotaContext,
} from './openai-quota-context.js';

export function bindOpenAiAccounting(
  ledger: QuotaLedger,
  id: string,
  context: OpenAiQuotaContext,
): BoundReservation<OpenAiUsage> {
  const matches = checkedOpenAiBinding(context);
  const accounting: BoundReservation<OpenAiUsage>['accounting'] = Object.freeze({
    assertReserved: (binding) => matches(binding) && ledger.assertOpenAiReserved(id, context),
    observe: (binding, usage) => matches(binding) && ledger.observeOpenAi(id, context, usage),
  });

  return Object.freeze({
    accounting,
    dispatch: (binding) => matches(binding) && ledger.dispatchOpenAi(id, context),
    dispatchGuarded: (binding, beforeSend, send) =>
      matches(binding) && ledger.dispatchOpenAiGuarded(id, context, beforeSend, send),
    release: () => ledger.releaseOpenAi(id, context),
  });
}
