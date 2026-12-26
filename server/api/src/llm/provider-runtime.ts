import { HttpException } from '@nestjs/common';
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
import { quotaPolicyFromEnvironment, quotaUnavailable, type QuotaPolicy } from './quota-policy.js';
import type { QuotaBindings, QuotaLedger } from './quota-ledger.js';
import {
  createOpenAiAccountingPolicy,
  createOpenAiQuotaContext,
  bindOpenAiAccounting,
  OPENAI_COST_BASIS,
} from './openai-accounting.js';
import { prepareOpenAiSummary, prepareOpenAiChat, type OpenAiPrepared } from './openai-prepared-request.js';
import {
  OpenAiProvider,
  type OpenAiAccountingBinding,
  type OpenAiGuardedTransport,
} from './openai-provider.js';
import { readOpenAiEnvironment, type OpenAiServerConfiguration } from './openai-environment.js';
import {
  readOpenAiKeyEnvironment,
  openAiKeyEnvironmentReady,
  type OpenAiEnvironment,
} from './openai-key-environment.js';
import type { OpenAiPolicy } from './openai-policy.js';
import { makeOpenAiTransport } from './openai-transport.js';
import { OPENAI_PROMPTS } from './openai-prompts.js';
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
  MODULEAPI_COST_BASIS,
} from './moduleapi-accounting.js';
import {
  prepareModuleApiSummary,
  prepareModuleApiSummaryCorrection,
  prepareModuleApiChat,
  type ModuleApiPrepared,
} from './moduleapi-prepared-request.js';
import {
  ModuleApiProvider,
  type ModuleApiAccountingBinding,
  type ModuleApiGuardedTransport,
} from './moduleapi-provider.js';
import { readModuleApiEnvironment, type ModuleApiServerConfiguration } from './moduleapi-environment.js';
import {
  readModuleApiKeyEnvironment,
  moduleApiKeyEnvironmentReady,
  type ModuleApiEnvironment,
} from './moduleapi-key-environment.js';
import { MODULEAPI_PROMPTS, type ModuleApiPolicy } from './moduleapi-policy.js';
import { makeModuleApiTransport } from './moduleapi-transport.js';

export const PROVIDER_RUNTIME_OPTIONS = Symbol('PROVIDER_RUNTIME_OPTIONS');
// Trusted DI seams only. Neither transport nor credential/config callbacks come from HTTP.
export type ProviderRuntimeOptions = Readonly<{
  environment?: () => OpenAiEnvironment;
  configuration?: () => OpenAiServerConfiguration | null;
  quotaPolicy?: () => QuotaPolicy | null;
  credential?: () => string;
  credentialReady?: () => boolean;
  transport?: (policy: OpenAiPolicy, maxConcurrent: number) => OpenAiGuardedTransport;
  moduleApiConfiguration?: () => ModuleApiServerConfiguration | null;
  moduleApiCredential?: () => string;
  moduleApiCredentialReady?: () => boolean;
  moduleApiTransport?: (policy: ModuleApiPolicy, maxConcurrent: number) => ModuleApiGuardedTransport;
}>;
export type LegacyProviderRuntime = {
  policy(): LlmPolicy | null;
  provider(): LlmProvider;
  resolve?: () => ProviderRuntimeSnapshot | null;
};
export function resolveProviderRuntime(runtime: LegacyProviderRuntime): ProviderRuntimeSnapshot | null {
  if (runtime.resolve) {
    return runtime.resolve();
  }

  const policy = runtime.policy();

  return policy ? openRouterRuntime(policy, () => runtime.provider()) : null;
}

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

export class PaidProviderAdmission {
  private readonly active = new Set<{ limit: number }>();
  acquire(limit: number, currentLimit = limit): () => void {
    if (![limit, currentLimit].every((value) => Number.isSafeInteger(value) && value >= 1 && value <= 8)) {
      throw configError();
    }

    const effectiveLimit = Math.min(limit, currentLimit, ...[...this.active].map((attempt) => attempt.limit));

    if (this.active.size >= effectiveLimit) {
      throw new HttpException({ errorCode: 'LLM_CAPACITY' }, 429);
    }

    const attempt = { limit: effectiveLimit };
    this.active.add(attempt);

    return () => {
      this.active.delete(attempt);
    };
  }
}

type PaidConfiguration = OpenAiServerConfiguration | ModuleApiServerConfiguration;
type PaidPolicy = OpenAiPolicy | ModuleApiPolicy;
type PaidResult = Awaited<ReturnType<OpenAiProvider['generate'] | ModuleApiProvider['generate']>>;
type PaidUsage = PaidResult['usage'];
type PaidBinding = OpenAiAccountingBinding | ModuleApiAccountingBinding;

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
  costBasis: PaidUsage['source'],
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

function paidReceipt(usage: PaidUsage, source: PaidUsage['source']): ChatReceipt | undefined {
  if (
    !usage.normal ||
    usage.input === undefined ||
    usage.output === undefined ||
    usage.costMicros === undefined
  ) {
    return undefined;
  }

  return Object.freeze({ input: usage.input, output: usage.output, costMicros: usage.costMicros, source });
}

// Keep the adapter's usage type paired with its own accounting implementation.
type PaidReservation<U extends PaidUsage> = {
  accounting: {
    assertReserved(binding: PaidBinding): boolean;
    observe(binding: PaidBinding, usage: U): boolean;
  };
  dispatchGuarded(binding: PaidBinding, beforeSend: () => void, send: () => void): boolean;
  release(): boolean;
};
type PaidAdapter<U extends PaidUsage> = {
  generate(
    request: OpenAiPrepared | ModuleApiPrepared,
    signal: AbortSignal,
    accounting: PaidReservation<U>['accounting'],
    guard: (binding: PaidBinding, send: () => undefined) => void,
  ): Promise<PaidResult>;
};

function paidAttempt<T, U extends PaidUsage>(
  id: string,
  bound: PaidReservation<U>,
  prepared: OpenAiPrepared | ModuleApiPrepared,
  provider: () => PaidAdapter<U>,
  acquire: () => () => void,
  source: U['source'],
  select: (result: PaidResult) => T,
): RuntimeAttempt<T> {
  return Object.freeze({
    id,
    release: () => {
      bound.release();
    },
    async generate(signal, fence, observed, dispatched) {
      let release: (() => void) | undefined;
      try {
        let adapter: PaidAdapter<U> | undefined;
        // Check authority and shared capacity before opening the lazy credential.
        // Transport repeats the full dispatch fence immediately before send.
        fence(() => {
          if (signal.aborted) {
            throw configError();
          }

          release = acquire();
          adapter = provider();
        });

        if (!adapter) {
          throw configError();
        }

        let received = false;
        const result = await adapter.generate(
          prepared,
          signal,
          {
            assertReserved: bound.accounting.assertReserved,
            observe(binding, usage) {
              const accepted = bound.accounting.observe(binding, usage);
              const receipt = accepted && paidReceipt(usage, source);

              if (receipt) {
                received = true;
                observed(receipt);
              }

              return accepted;
            },
          },
          (binding, send) =>
            fence(() => {
              if (!bound.dispatchGuarded(binding, () => dispatched?.(), send)) {
                throw quotaUnavailable();
              }
            }),
        );

        if (!received) {
          throw quotaUnavailable();
        }

        return select(result);
      } finally {
        release?.();
      }
    },
  });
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
  const settings = accountingSettings(
    config,
    policy,
    quota,
    'text-tokens-only-no-additional-fees',
    OPENAI_COST_BASIS,
  );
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

export function selectedProvider(
  environment: ModuleApiEnvironment,
): 'openrouter' | 'openai' | 'moduleapi' | null {
  const value = environment.LLM_PROVIDER;

  if (value === undefined || value === 'openrouter') {
    return 'openrouter';
  }

  return value === 'openai' || value === 'moduleapi' ? value : null;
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
  const settings = accountingSettings(
    config,
    policy,
    quota,
    'estimate-only-effective-tariff-not-verified',
    MODULEAPI_COST_BASIS,
  );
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

type RuntimeEntry<C> = { configuration: C; runtime: ProviderRuntimeSnapshot | null };

function cachedRuntime<C>(
  snapshots: Map<string, RuntimeEntry<C>>,
  configuration: C,
  quota: QuotaPolicy | null,
  create: (quota: QuotaPolicy) => ProviderRuntimeSnapshot | null,
): RuntimeEntry<C> {
  if (!quota) {
    return { configuration, runtime: null };
  }

  const key = hashValue([configuration, quota]);
  const existing = snapshots.get(key);

  if (existing) {
    return existing;
  }

  // Keep old snapshots alive for attempts/receipts; bounded rotations fail closed.
  if (snapshots.size >= 4) {
    return { configuration, runtime: null };
  }

  const runtime = create(quota);
  const snapshot = Object.freeze({ configuration, runtime });
  snapshots.set(key, snapshot);

  return snapshot;
}

// Recheck provider selection and current limits at admission, even for an old snapshot.
function currentConfiguration(
  resolver: ModuleApiRuntimeResolver | OpenAiRuntimeResolver,
  provider: 'moduleapi' | 'openai',
) {
  if (resolver.selected() !== provider) {
    throw configError();
  }

  const current = resolver.inspect();

  if (!current.runtime || !current.configuration) {
    throw configError();
  }

  return current.configuration;
}

export class ModuleApiRuntimeResolver {
  private readonly snapshots = new Map<string, RuntimeEntry<ModuleApiServerConfiguration>>();
  constructor(
    private readonly options: ProviderRuntimeOptions = {},
    private readonly admission = new PaidProviderAdmission(),
  ) {}
  environment(): ModuleApiEnvironment {
    return this.options.environment?.() ?? process.env;
  }
  selected() {
    return selectedProvider(this.environment());
  }
  inspect(): { configuration: ModuleApiServerConfiguration | null; runtime: ProviderRuntimeSnapshot | null } {
    const configuration = this.options.moduleApiConfiguration
      ? this.options.moduleApiConfiguration()
      : readModuleApiEnvironment(MODULEAPI_PROMPTS, this.environment());

    if (!configuration) {
      return { configuration: null, runtime: null };
    }

    const quota = this.options.quotaPolicy
      ? this.options.quotaPolicy()
      : quotaPolicyFromEnvironment(this.environment());

    return cachedRuntime(this.snapshots, configuration, quota, (policy) =>
      this.createRuntime(configuration, policy),
    );
  }
  private createRuntime(configuration: ModuleApiServerConfiguration, quota: QuotaPolicy) {
    let transport: ModuleApiGuardedTransport | undefined;

    return createModuleApiRuntime(
      configuration,
      quota,
      () => {
        transport ??= (this.options.moduleApiTransport ?? makeModuleApiTransport)(
          configuration.policy,
          configuration.maxConcurrent,
        );

        return new ModuleApiProvider(
          configuration.policy,
          this.options.moduleApiCredential
            ? this.options.moduleApiCredential()
            : readModuleApiKeyEnvironment(this.environment()),
          transport,
        );
      },
      () => {
        const current = currentConfiguration(this, 'moduleapi');

        return this.admission.acquire(configuration.maxConcurrent, current.maxConcurrent);
      },
    );
  }
  credentialReady(): boolean {
    return this.options.moduleApiCredentialReady?.() ?? moduleApiKeyEnvironmentReady(this.environment());
  }
}

export class OpenAiRuntimeResolver {
  private readonly snapshots = new Map<string, RuntimeEntry<OpenAiServerConfiguration>>();
  constructor(
    private readonly options: ProviderRuntimeOptions = {},
    private readonly admission = new PaidProviderAdmission(),
  ) {}
  environment(): OpenAiEnvironment {
    return this.options.environment?.() ?? process.env;
  }
  selected(): 'openrouter' | 'openai' | 'moduleapi' | null {
    return selectedProvider(this.environment());
  }
  inspect(): { configuration: OpenAiServerConfiguration | null; runtime: ProviderRuntimeSnapshot | null } {
    const configuration = this.options.configuration
      ? this.options.configuration()
      : readOpenAiEnvironment(OPENAI_PROMPTS, this.environment());

    if (!configuration) {
      return { configuration: null, runtime: null };
    }

    const quota = this.options.quotaPolicy
      ? this.options.quotaPolicy()
      : quotaPolicyFromEnvironment(this.environment());

    return cachedRuntime(this.snapshots, configuration, quota, (policy) =>
      this.createRuntime(configuration, policy),
    );
  }
  private createRuntime(configuration: OpenAiServerConfiguration, quota: QuotaPolicy) {
    let transport: OpenAiGuardedTransport | undefined;

    return createOpenAiRuntime(
      configuration,
      quota,
      () => {
        transport ??= (this.options.transport ?? makeOpenAiTransport)(
          configuration.policy,
          configuration.maxConcurrent,
        );

        return new OpenAiProvider(
          configuration.policy,
          this.options.credential ? this.options.credential() : readOpenAiKeyEnvironment(this.environment()),
          transport,
        );
      },
      () => {
        const current = currentConfiguration(this, 'openai');

        return this.admission.acquire(configuration.maxConcurrent, current.maxConcurrent);
      },
    );
  }
  credentialReady(): boolean {
    return this.options.credentialReady?.() ?? openAiKeyEnvironmentReady(this.environment());
  }
}
