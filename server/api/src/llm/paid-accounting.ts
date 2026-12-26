import { createHash } from 'node:crypto';
import type { ModuleApiPolicy } from './moduleapi-policy.js';
import type { OpenAiPolicy } from './openai-policy.js';
import type { PaidAccounting, PaidBinding } from './paid-dispatch.js';
import type { PaidPreparedRequest } from './paid-prepared-request.js';
import { validateBinding, type QuotaBindings } from './quota-binding.js';
import {
  checkedQuotaMonetaryPolicy,
  freezeQuota,
  quotaCoversRequest,
  quotaUnavailable,
  sameVector,
  type QuotaPolicy,
  type Vector,
} from './quota-policy.js';
import { exact } from './response.js';

type Policy = OpenAiPolicy | ModuleApiPolicy;
type Terms = { contract: string; billing: string; costBasis: string };
type Limit<P extends Policy> = Pick<P, 'monetaryLimit'>;
type Pricing<P extends Policy> = {
  checkPolicy: (provider: P) => void;
  checkRequest: (request: PaidPreparedRequest, provider: P) => void;
  limit: (source: Limit<P>, quota?: QuotaPolicy) => Limit<P>;
  estimate: (input: number, output: number, provider: P) => number;
  reserve: (input: number, provider: P) => Vector;
};

function validSettings(
  config: unknown,
  provider: Policy,
  quota: QuotaPolicy,
  terms: Terms,
  explicitMode: boolean,
): config is { revision: string } {
  const keys = ['enabled', 'revision', 'providerPolicyVersion', 'quotaPolicyVersion', 'billing', 'costBasis'];

  if (explicitMode) {
    keys.push('monetaryLimit');
  }

  return (
    exact(config, keys) &&
    (!explicitMode ||
      (config.monetaryLimit === provider.monetaryLimit &&
        config.monetaryLimit === quota.monetaryLimit &&
        (config.monetaryLimit === 'capped' || config.monetaryLimit === 'uncapped'))) &&
    config.enabled === true &&
    typeof config.revision === 'string' &&
    config.revision !== 'undecided' &&
    /^[A-Za-z0-9._-]{1,80}$/.test(config.revision) &&
    config.providerPolicyVersion === provider.version &&
    config.quotaPolicyVersion === quota.version &&
    config.billing === terms.billing &&
    config.costBasis === terms.costBasis &&
    /^[a-f0-9]{64}$/.test(quota.version)
  );
}

// Each provider owns a separate registry. Matching values, prices or versions
// cannot authorize a copied approval or a request issued under another policy.
export function createAccountingRegistry<P extends Policy, const T extends Terms>(
  terms: T,
  pricing: Pricing<P>,
) {
  type Accepted = { provider: P; quota: QuotaPolicy };
  type Approval = Readonly<
    {
      enabled: true;
      revision: string;
      providerPolicyVersion: string;
      quotaPolicyVersion: string;
      billing: T['billing'];
      costBasis: T['costBasis'];
      version: string;
    } & Limit<P>
  >;
  type Context = Readonly<{
    binding: Readonly<QuotaBindings>;
    reserve: Vector;
    accounting: Readonly<
      {
        contract: T['contract'];
        provider: P['provider'];
        model: P['model'];
        operation: PaidPreparedRequest['operation'];
        providerPolicyVersion: string;
        accountingPolicyVersion: string;
        quotaPolicyVersion: string;
        inputPriceMicrosPerMillion: number;
        outputPriceMicrosPerMillion: number;
        requestBudgetMicros: number | null;
        billing: T['billing'];
        costBasis: T['costBasis'];
      } & Limit<P>
    >;
  }>;
  const approvals = new WeakMap<Approval, Accepted>();
  const contexts = new WeakMap<Context, Accepted>();

  function approve(config: unknown, provider: P, quota: QuotaPolicy): Approval | null {
    try {
      pricing.checkPolicy(provider);
      checkedQuotaMonetaryPolicy(quota);
      const limit = pricing.limit(provider, quota);

      if (!validSettings(config, provider, quota, terms, Object.hasOwn(limit, 'monetaryLimit'))) {
        return null;
      }

      const requestCost = () =>
        provider.monetaryLimit === 'uncapped'
          ? pricing.estimate(provider.inputTokens, provider.outputTokens, provider)
          : provider.requestBudgetMicros;

      if (!quotaCoversRequest(quota, provider, requestCost)) {
        return null;
      }

      // Property order is part of the stored accounting version.
      const settings = {
        enabled: true as const,
        revision: config.revision,
        providerPolicyVersion: provider.version,
        quotaPolicyVersion: quota.version,
        billing: terms.billing,
        costBasis: terms.costBasis,
        ...limit,
      };
      const version = createHash('sha256')
        .update(JSON.stringify({ contract: terms.contract, ...settings }))
        .digest('hex');
      const approval: Approval = Object.freeze({ ...settings, version });
      approvals.set(approval, Object.freeze({ provider, quota: freezeQuota(quota) }));

      return approval;
    } catch {
      return null;
    }
  }

  function createContext(
    binding: QuotaBindings,
    request: PaidPreparedRequest,
    provider: P,
    approval: Approval,
  ): Context {
    pricing.checkRequest(request, provider);
    const accepted = approvals.get(approval);

    if (
      !accepted ||
      accepted.provider !== provider ||
      binding.policyVersion !== provider.version ||
      binding.requestHash !== request.hash
    ) {
      throw quotaUnavailable();
    }

    validateBinding(binding);
    const reserve = pricing.reserve(request.reserve.input, provider);

    if (!sameVector(reserve, request.reserve)) {
      throw quotaUnavailable();
    }

    const context: Context = Object.freeze({
      binding: Object.freeze({ ...binding }),
      reserve,
      accounting: Object.freeze({
        contract: terms.contract,
        provider: provider.provider,
        model: provider.model,
        operation: request.operation,
        providerPolicyVersion: provider.version,
        accountingPolicyVersion: approval.version,
        quotaPolicyVersion: accepted.quota.version,
        inputPriceMicrosPerMillion: provider.inputPriceMicrosPerMillion,
        outputPriceMicrosPerMillion: provider.outputPriceMicrosPerMillion,
        requestBudgetMicros: provider.requestBudgetMicros,
        billing: approval.billing,
        costBasis: terms.costBasis,
        ...pricing.limit(approval),
      }),
    });
    contexts.set(context, accepted);

    return context;
  }

  function checkContext(context: Context): Accepted {
    const accepted = contexts.get(context);

    if (!accepted) {
      throw quotaUnavailable();
    }

    return accepted;
  }

  function bind<Usage>(context: Context, actions: LedgerActions<Usage>): BoundReservation<Usage> {
    checkContext(context);
    const matches = (binding: PaidBinding) =>
      binding.operation === context.accounting.operation &&
      binding.policyVersion === context.binding.policyVersion &&
      binding.requestHash === context.binding.requestHash &&
      sameVector(binding.reserve, context.reserve);
    const accounting: PaidAccounting<Usage> = Object.freeze({
      assertReserved: (binding) => matches(binding) && actions.assertReserved(),
      observe: (binding, usage) => matches(binding) && actions.observe(usage),
    });

    return Object.freeze({
      accounting,
      dispatch: (binding) => matches(binding) && actions.dispatch(),
      dispatchGuarded: (binding, beforeSend, send) =>
        matches(binding) && actions.dispatchGuarded(beforeSend, send),
      release: () => actions.release(),
    });
  }

  return { approve, createContext, checkContext, bind };
}

// The ledger commits dispatch before the final synchronous check and send.
// Only rejection before entering send can compensate that dispatch.
type LedgerActions<Usage> = {
  assertReserved(): boolean;
  observe(usage: Usage): boolean;
  dispatch(): boolean;
  dispatchGuarded(beforeSend: () => void, send: () => void): boolean;
  release(): boolean;
};
export type BoundReservation<Usage> = Readonly<{
  accounting: PaidAccounting<Usage>;
  dispatch: (binding: PaidBinding) => boolean;
  dispatchGuarded: (binding: PaidBinding, beforeSend: () => void, send: () => void) => boolean;
  release: () => boolean;
}>;
