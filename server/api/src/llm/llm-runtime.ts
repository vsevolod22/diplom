import { Inject, Injectable, Optional } from '@nestjs/common';
import { PUBLIC_LLM_REPORTS } from './report-context.js';
import { CEILINGS, policyFromEnvironment, publicFreePolicy, type LlmPolicy } from './policy.js';
import { productionProvider, configError, type LlmProvider } from './openrouter-provider.js';
import { openRouterTransportForPolicy } from './openrouter-transport.js';
import { PUBLIC_OPENROUTER_KEY_FILE } from './public-key-file.js';
import { publicCredentialStatus, openAiReadiness, moduleApiReadiness } from './public-readiness.js';
import {
  OpenAiRuntimeResolver,
  ModuleApiRuntimeResolver,
  PaidProviderAdmission,
  PROVIDER_RUNTIME_OPTIONS,
  openRouterRuntime,
  type ProviderRuntimeOptions,
} from './provider-runtime.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';

@Injectable()
export class LlmRuntime {
  private readonly openAi: OpenAiRuntimeResolver;
  private readonly moduleApi: ModuleApiRuntimeResolver;
  constructor(
    @Optional() @Inject(PUBLIC_LLM_REPORTS) private readonly publicReports = false,
    @Optional() @Inject(PROVIDER_RUNTIME_OPTIONS) options?: ProviderRuntimeOptions,
  ) {
    const admission = new PaidProviderAdmission();
    this.openAi = new OpenAiRuntimeResolver(options, admission);
    this.moduleApi = new ModuleApiRuntimeResolver(options, admission);
  }
  resolve(): ProviderRuntimeSnapshot | null {
    const selected = this.publicReports ? this.openAi.selected() : 'openrouter';

    if (selected === null) {
      return null;
    }

    if (selected === 'openai') {
      return this.openAi.inspect().runtime;
    }

    if (selected === 'moduleapi') {
      return this.moduleApi.inspect().runtime;
    }

    const policy = this.policy();

    return policy ? openRouterRuntime(policy, () => this.provider()) : null;
  }
  openAiReadiness(quotaAvailable: boolean, historyAvailable: boolean) {
    return this.publicReports && this.openAi.selected() === 'openai'
      ? openAiReadiness(this.openAi, quotaAvailable, historyAvailable)
      : null;
  }
  moduleApiReadiness(quotaAvailable: boolean, historyAvailable: boolean) {
    return this.publicReports && this.moduleApi.selected() === 'moduleapi'
      ? moduleApiReadiness(this.moduleApi, quotaAvailable, historyAvailable)
      : null;
  }
  policy(env: NodeJS.ProcessEnv = process.env): LlmPolicy | null {
    const policy = policyFromEnvironment(env);

    if (
      !this.publicReports &&
      policy &&
      (policy.timeoutMs > CEILINGS.timeoutMs || policy.outputTokens > CEILINGS.outputTokens)
    ) {
      return null;
    }

    return this.publicReports && !publicFreePolicy(policy) ? null : policy;
  }
  provider(env: NodeJS.ProcessEnv = process.env): LlmProvider {
    if (
      this.publicReports &&
      (env.OPENROUTER_API_KEY_FILE !== PUBLIC_OPENROUTER_KEY_FILE || env.OPENROUTER_API_KEY !== undefined)
    ) {
      throw configError();
    }

    if (this.publicReports) {
      const policy = this.policy(env);

      if (!policy) {
        throw configError();
      }

      return productionProvider(env, openRouterTransportForPolicy(policy));
    }

    return productionProvider(env);
  }
  credentialStatus() {
    return publicCredentialStatus();
  }
}
