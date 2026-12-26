import { paidRequestInit, receivePaidResponse } from './paid-response.js';
import {
  beginPaidDispatch,
  checkPaidTransport,
  type GuardedTransport,
  type PaidAccounting,
  type PaidBinding,
  type PaidSendGuard,
} from './paid-dispatch.js';
import {
  MODULEAPI_ENDPOINT,
  checkedModuleApiPolicy,
  moduleApiConfigurationError,
  moduleApiReturnedModels,
  type ModuleApiPolicy,
} from './moduleapi-policy.js';
import {
  checkedModuleApiPrepared,
  validateModuleApiPreparedReply,
  type ModuleApiPrepared,
} from './moduleapi-prepared-request.js';
import { observeModuleApiUsage, type ModuleApiUsage } from './moduleapi-usage.js';

// Trusted transport seam, NOT a production network implementation. It must use
// the fixed endpoint, forbid redirects, honor abort and invoke guard immediately
// before writing any request bytes. There is deliberately no fetch/default transport.
export type ModuleApiGuardedTransport = GuardedTransport<typeof MODULEAPI_ENDPOINT>;
export type ModuleApiAccountingBinding = PaidBinding;
export type ModuleApiAccounting = PaidAccounting<ModuleApiUsage>;
export type ModuleApiSendGuard = PaidSendGuard;
const attempted = new WeakSet<ModuleApiPrepared>();

export class ModuleApiProvider {
  readonly #policy: ModuleApiPolicy;
  readonly #key: string;
  readonly #transport: ModuleApiGuardedTransport;
  constructor(policy: ModuleApiPolicy, key: string, transport: ModuleApiGuardedTransport) {
    checkedModuleApiPolicy(policy);
    checkPaidTransport(key, transport, moduleApiConfigurationError);
    this.#policy = policy;
    this.#key = key;
    this.#transport = transport;
  }

  async generate(
    request: ModuleApiPrepared,
    signal: AbortSignal,
    accounting: ModuleApiAccounting,
    guard: ModuleApiSendGuard,
  ) {
    checkedModuleApiPrepared(request, this.#policy);
    const binding = beginPaidDispatch(
      attempted,
      request,
      signal,
      accounting,
      guard,
      moduleApiConfigurationError,
    );
    const received = await this.receive(request, signal, accounting, guard, binding);

    // Run the existing grounding/Russian validators after usage accounting. Never
    // translate, repair, retry, publish or persist a reply inside this adapter.
    return {
      ...validateModuleApiPreparedReply(request, this.#policy, received.value),
      usage: received.usage,
    };
  }

  private receive(
    request: ModuleApiPrepared,
    signal: AbortSignal,
    accounting: ModuleApiAccounting,
    guard: ModuleApiSendGuard,
    binding: ModuleApiAccountingBinding,
  ): Promise<{ value: unknown; usage: ModuleApiUsage }> {
    const policy = this.#policy;

    return receivePaidResponse(
      signal,
      policy,
      { binding, accounting, guard },
      {
        dispatch: (dispatchSignal, check) =>
          this.#transport.sendGuarded(
            MODULEAPI_ENDPOINT,
            paidRequestInit(dispatchSignal, this.#key, request.body),
            check,
          ),
        acceptsModel: (model) => moduleApiReturnedModels(policy.model).some((allowed) => model === allowed),
        normalizeUsage: (raw) => observeModuleApiUsage(raw, request.reserve, policy),
      },
    );
  }
}
