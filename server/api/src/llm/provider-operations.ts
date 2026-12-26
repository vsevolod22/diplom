import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import { hashValue, HISTORY, validateChatReply } from './history-contract.js';
import { prepareSummary, prepareHistory, type PreparedRequest } from './prepared-request.js';
import {
  OpenRouterProvider,
  configError,
  type LlmProvider,
  type UsageReceipt,
} from './openrouter-provider.js';
import { disclosure, publicFreePolicy, type LlmPolicy } from './policy.js';
import { validateReply } from './response.js';
import { quotaUnavailable, type QuotaPolicy } from './quota-policy.js';
import type { QuotaBindings, QuotaLedger } from './quota-ledger.js';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  bindOpenAiAccounting,
  OPENAI_COST_BASIS,
} from './openai-accounting.js';
import { OPENAI_BILLING } from './openai-cost-basis.js';
import { prepareOpenAiSummary, prepareOpenAiChat, type OpenAiPrepared } from './openai-prepared-request.js';
import type { OpenAiProvider } from './openai-provider.js';
import type { OpenAiServerConfiguration } from './openai-environment.js';
import type { OpenAiPolicy } from './openai-policy.js';
import {
  openAiDisclosure,
  moduleApiDisclosure,
  MODULEAPI_ESTIMATE_SOURCE,
  OPENAI_ESTIMATE_SOURCE,
  OPENROUTER_RECEIPT_SOURCE,
  type ChatReceipt,
} from './provider-browser-contract.js';
import type {
  PreparedOperation,
  ProviderRuntimeSnapshot,
  RuntimeAttempt,
  RuntimeSendFence,
} from './provider-runtime-contract.js';
import {
  createModuleApiAccountingPolicy,
  createModuleApiQuotaContext,
  bindModuleApiAccounting,
  MODULEAPI_BILLING,
  MODULEAPI_COST_BASIS,
} from './moduleapi-accounting.js';
import {
  prepareModuleApiSummary,
  prepareModuleApiSummaryCorrection,
  prepareModuleApiChat,
  type ModuleApiPrepared,
} from './moduleapi-prepared-request.js';
import type { ModuleApiProvider } from './moduleapi-provider.js';
import type { ModuleApiServerConfiguration } from './moduleapi-environment.js';
import type { ModuleApiPolicy } from './moduleapi-policy.js';
import { paidAttempt, PaidProviderAdmission, type PaidResult } from './paid-runtime-attempt.js';

function runtimeFields(policy: LlmPolicy | OpenAiPolicy | ModuleApiPolicy, version: string) {
  return {
    chatVersion: hashValue([version, HISTORY.version, 'question-history-decisions-retained-no-output-cache']),
    providerPolicyVersion: policy.version,
    timeoutMs: policy.timeoutMs,
    requestBytes: policy.requestBytes,
    responseBytes: policy.responseBytes,
    findings: policy.findings,
    outputTokens: policy.outputTokens,
  };
}

function openRouterReceipt(accepted: boolean, usage: Parameters<UsageReceipt['observe']>[0]): ChatReceipt {
  if (!accepted || usage.input === undefined || usage.output === undefined || usage.costMicros !== 0) {
    throw quotaUnavailable();
  }

  return Object.freeze({
    input: usage.input,
    output: usage.output,
    costMicros: 0,
    source: OPENROUTER_RECEIPT_SOURCE,
  });
}

function sendOpenRouter(
  adapter: LlmProvider,
  prepared: PreparedRequest,
  policy: LlmPolicy,
  chat: boolean,
  signal: AbortSignal,
  accounting: UsageReceipt,
  guard: RuntimeSendFence,
) {
  if (chat || adapter instanceof OpenRouterProvider) {
    if (!(adapter instanceof OpenRouterProvider)) {
      throw configError();
    }

    return adapter.generateGuarded(prepared, policy, signal, accounting, guard);
  }

  // Only trusted injected summary fixtures use the synchronous legacy seam.
  if (!adapter.summarizePrepared) {
    throw configError();
  }

  let pending: Promise<unknown> | undefined;
  guard(() => {
    pending = adapter.summarizePrepared!(prepared, policy, signal, accounting);
  });

  if (!pending) {
    throw quotaUnavailable();
  }

  return pending;
}

export function openRouterRuntime(policy: LlmPolicy, provider: () => LlmProvider): ProviderRuntimeSnapshot {
  function operation<T>(
    prepared: PreparedRequest,
    validate: (value: unknown) => T,
    chat: boolean,
  ): PreparedOperation<T> {
    let admittedAdapter: LlmProvider | undefined;
    const checkAdapter = () => {
      admittedAdapter = provider();

      if (!(admittedAdapter instanceof OpenRouterProvider)) {
        throw configError();
      }
    };

    return Object.freeze({
      hash: prepared.hash,
      reserve: prepared.reserve,
      ...(chat ? { checkAdapter } : {}),
      snapshot: (ledger: QuotaLedger, binding: QuotaBindings) =>
        ledger.snapshot(binding.subject, binding.scanId, prepared.reserve),
      reserveAttempt: (ledger: QuotaLedger, binding: QuotaBindings): RuntimeAttempt<T> => {
        const id = ledger.reserve(binding, prepared.reserve);

        return Object.freeze({
          id,
          release: () => {
            ledger.release(id);
          },
          async generate(signal, fence, observed, dispatched) {
            const adapter = admittedAdapter ?? provider();
            let receipt: ChatReceipt | undefined;
            const accounting: UsageReceipt = {
              policy: ledger.policy,
              observe: (usage) => {
                receipt = openRouterReceipt(ledger.observe(id, usage), usage);
                observed(receipt);
              },
            };
            const raw = await sendOpenRouter(adapter, prepared, policy, chat, signal, accounting, (send) =>
              fence(() => {
                if (!ledger.dispatch(id)) {
                  throw quotaUnavailable();
                }

                dispatched?.();
                send();
              }),
            );

            if (!receipt) {
              throw quotaUnavailable();
            }

            return validate(raw);
          },
        });
      },
    });
  }

  return Object.freeze({
    provider: 'OpenRouter',
    version: policy.version,
    ...runtimeFields(policy, policy.version),
    chatEnabled: policy.freeOnly,
    durableSummary: publicFreePolicy(policy),
    summaryPolicy: policy,
    disclosure: () => disclosure(policy),
    prepareSummary: (report) =>
      operation(prepareSummary(report, policy), (raw) => validateReply(raw, report, policy.freeOnly), false),
    prepareChat: (context) =>
      operation(prepareHistory(context, policy), (raw) => validateChatReply(raw, context.report, true), true),
  });
}

type PaidConfiguration = OpenAiServerConfiguration | ModuleApiServerConfiguration;
type PaidPolicy = OpenAiPolicy | ModuleApiPolicy;

function paidRuntimeFields<P extends PaidPolicy, Name extends P['provider']>(
  provider: Name,
  policy: P,
  version: string,
) {
  return {
    provider,
    version,
    ...runtimeFields(policy, version),
    chatEnabled: true,
    durableSummary: true,
    summaryPolicy: Object.freeze({
      provider,
      version,
      policy,
      findings: policy.findings,
      requestBytes: policy.requestBytes,
      responseBytes: policy.responseBytes,
    }),
  };
}

function accountingSettings(
  config: PaidConfiguration,
  policy: PaidPolicy,
  quota: QuotaPolicy,
  billing: string,
  costBasis: PaidResult['usage']['source'],
) {
  if (
    !config.accountingRevision ||
    config.spending.userBudgetMicros !== quota.user.costMicros ||
    config.spending.scanBudgetMicros !== quota.scan.costMicros
  ) {
    return null;
  }

  return {
    enabled: true,
    revision: config.accountingRevision,
    providerPolicyVersion: policy.version,
    quotaPolicyVersion: quota.version,
    billing,
    costBasis,
    ...(policy.monetaryLimit === undefined ? {} : { monetaryLimit: policy.monetaryLimit }),
  };
}

function selectSummary(result: PaidResult) {
  if (result.operation !== 'summary') {
    throw configError();
  }

  return result.value;
}

function selectChat(result: PaidResult) {
  if (result.operation !== 'chat') {
    throw configError();
  }

  return result.value;
}

// Approval and prepared requests keep this SAME branded policy object. Versions
// compare current authority; they never replace the factory's object provenance.
export function createOpenAiRuntime(
  config: OpenAiServerConfiguration,
  quota: QuotaPolicy,
  provider: () => OpenAiProvider,
  admit?: () => () => void,
): ProviderRuntimeSnapshot | null {
  const admission = new PaidProviderAdmission();
  const acquire = admit ?? (() => admission.acquire(config.maxConcurrent));
  const policy = config.policy;
  const settings = accountingSettings(config, policy, quota, OPENAI_BILLING, OPENAI_COST_BASIS);
  const approval = settings && createOpenAiAccountingPolicy(settings, policy, quota);

  if (!approval) {
    return null;
  }

  const version = hashValue(['openai-runtime-v1', policy.version, quota.version, approval.version]);
  const operation = <T>(
    prepared: OpenAiPrepared,
    select: (result: PaidResult) => T,
  ): PreparedOperation<T> => {
    const contextFor = (binding: QuotaBindings) =>
      createOpenAiQuotaContext(binding, prepared, policy, approval);

    return Object.freeze({
      hash: prepared.hash,
      reserve: prepared.reserve,
      snapshot: (ledger: QuotaLedger, binding: QuotaBindings) => ledger.snapshotOpenAi(contextFor(binding)),
      reserveAttempt: (ledger: QuotaLedger, binding: QuotaBindings): RuntimeAttempt<T> => {
        const context = contextFor(binding),
          id = ledger.reserveOpenAi(context),
          bound = bindOpenAiAccounting(ledger, id, context);

        return paidAttempt(id, bound, prepared, provider, acquire, OPENAI_ESTIMATE_SOURCE, select);
      },
    });
  };

  return Object.freeze({
    ...paidRuntimeFields('OpenAI', policy, version),
    disclosure: (report) =>
      openAiDisclosure(policy, quota, !!report.profile, report.scope === GITHUB_SCAN_SCOPE),
    prepareSummary: (report) => operation(prepareOpenAiSummary(report, policy), selectSummary),
    prepareChat: (context) => operation(prepareOpenAiChat(context, policy), selectChat),
  });
}

export function createModuleApiRuntime(
  config: ModuleApiServerConfiguration,
  quota: QuotaPolicy,
  provider: () => ModuleApiProvider,
  admit?: () => () => void,
): ProviderRuntimeSnapshot | null {
  const admission = new PaidProviderAdmission();
  const acquire = admit ?? (() => admission.acquire(config.maxConcurrent));
  const policy = config.policy;
  const settings = accountingSettings(config, policy, quota, MODULEAPI_BILLING, MODULEAPI_COST_BASIS);
  const approval = settings && createModuleApiAccountingPolicy(settings, policy, quota);

  if (!approval) {
    return null;
  }

  const version = hashValue(['moduleapi-runtime-v1', policy.version, quota.version, approval.version]);
  const operation = <T>(
    prepared: ModuleApiPrepared,
    select: (result: PaidResult) => T,
    sourceSummary = false,
  ): PreparedOperation<T> => {
    const contextFor = (binding: QuotaBindings) =>
      createModuleApiQuotaContext(binding, prepared, policy, approval);

    return Object.freeze({
      hash: prepared.hash,
      reserve: prepared.reserve,
      ...(sourceSummary
        ? {
            alreadySent: (ledger: QuotaLedger, binding: QuotaBindings) =>
              ledger.moduleApiAlreadySent(contextFor(binding)),
          }
        : {}),
      snapshot: (ledger: QuotaLedger, binding: QuotaBindings) =>
        ledger.snapshotModuleApi(contextFor(binding)),
      reserveAttempt: (ledger: QuotaLedger, binding: QuotaBindings): RuntimeAttempt<T> => {
        const context = contextFor(binding),
          id = ledger.reserveModuleApi(context, { singleSend: sourceSummary });
        const bound = bindModuleApiAccounting(ledger, id, context);

        return paidAttempt(id, bound, prepared, provider, acquire, MODULEAPI_ESTIMATE_SOURCE, select);
      },
    });
  };

  return Object.freeze({
    ...paidRuntimeFields('ModuleAPI', policy, version),
    disclosure: (report) =>
      moduleApiDisclosure(policy, quota, !!report.profile, report.scope === GITHUB_SCAN_SCOPE),
    prepareSummary: (report) =>
      operation(prepareModuleApiSummary(report, policy), selectSummary, report.scope === GITHUB_SCAN_SCOPE),
    prepareSummaryCorrection: (report) =>
      operation(prepareModuleApiSummaryCorrection(report, policy), selectSummary),
    prepareChat: (context) => operation(prepareModuleApiChat(context, policy), selectChat),
  });
}
