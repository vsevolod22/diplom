import { hashValue } from './history-contract.js';
import { configError, type LlmProvider } from './openrouter-provider.js';
import type { LlmPolicy } from './policy.js';
import { quotaPolicyFromEnvironment, type QuotaPolicy } from './quota-policy.js';
import { OpenAiProvider, type OpenAiGuardedTransport } from './openai-provider.js';
import { readOpenAiEnvironment, type OpenAiServerConfiguration } from './openai-environment.js';
import {
  readOpenAiKeyEnvironment,
  openAiKeyEnvironmentReady,
  type OpenAiEnvironment,
} from './openai-key-environment.js';
import type { OpenAiPolicy } from './openai-policy.js';
import { makeOpenAiTransport } from './openai-transport.js';
import { OPENAI_PROMPTS } from './openai-prompts.js';
import { ModuleApiProvider, type ModuleApiGuardedTransport } from './moduleapi-provider.js';
import { readModuleApiEnvironment, type ModuleApiServerConfiguration } from './moduleapi-environment.js';
import {
  readModuleApiKeyEnvironment,
  moduleApiKeyEnvironmentReady,
  type ModuleApiEnvironment,
} from './moduleapi-key-environment.js';
import { MODULEAPI_PROMPTS, type ModuleApiPolicy } from './moduleapi-policy.js';
import { makeModuleApiTransport } from './moduleapi-transport.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import { PaidProviderAdmission } from './paid-runtime-attempt.js';
import { createModuleApiRuntime, createOpenAiRuntime, openRouterRuntime } from './provider-operations.js';

export { PaidProviderAdmission, createModuleApiRuntime, createOpenAiRuntime, openRouterRuntime };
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

export function selectedProvider(
  environment: ModuleApiEnvironment,
): 'openrouter' | 'openai' | 'moduleapi' | null {
  const value = environment.LLM_PROVIDER;

  if (value === undefined || value === 'openrouter') {
    return 'openrouter';
  }

  return value === 'openai' || value === 'moduleapi' ? value : null;
}

type RuntimeEntry<C> = { configuration: C; runtime: ProviderRuntimeSnapshot | null };

function inspectRuntime<C>(
  snapshots: Map<string, RuntimeEntry<C>>,
  configuration: C | null,
  options: ProviderRuntimeOptions,
  environment: () => OpenAiEnvironment,
  create: (config: C, quota: QuotaPolicy) => ProviderRuntimeSnapshot | null,
): RuntimeEntry<C | null> {
  if (!configuration) {
    return { configuration: null, runtime: null };
  }

  const quota = options.quotaPolicy ? options.quotaPolicy() : quotaPolicyFromEnvironment(environment());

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

  const runtime = create(configuration, quota);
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

    return inspectRuntime(
      this.snapshots,
      configuration,
      this.options,
      () => this.environment(),
      (config, quota) => this.createRuntime(config, quota),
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

    return inspectRuntime(
      this.snapshots,
      configuration,
      this.options,
      () => this.environment(),
      (config, quota) => this.createRuntime(config, quota),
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
