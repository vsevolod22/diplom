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
  OPENAI_ENDPOINT,
  checkedOpenAiPolicy,
  openAiConfigurationError,
  type OpenAiPolicy,
} from './openai-policy.js';
import {
  checkedOpenAiPrepared,
  validateOpenAiPreparedReply,
  type OpenAiPrepared,
} from './openai-prepared-request.js';
import { observeOpenAiUsage, type OpenAiUsage } from './openai-usage.js';

// Trusted transport seam, NOT a production network implementation. It must use
// the fixed endpoint, forbid redirects, honor abort and invoke guard immediately
// before writing any request bytes. There is deliberately no fetch/default transport.
export type OpenAiGuardedTransport = GuardedTransport<typeof OPENAI_ENDPOINT>;
export type OpenAiAccountingBinding = PaidBinding;
export type OpenAiAccounting = PaidAccounting<OpenAiUsage>;
export type OpenAiSendGuard = PaidSendGuard;
const attempted = new WeakSet<OpenAiPrepared>();

export class OpenAiProvider {
  readonly #policy: OpenAiPolicy;
  readonly #key: string;
  readonly #transport: OpenAiGuardedTransport;
  constructor(policy: OpenAiPolicy, key: string, transport: OpenAiGuardedTransport) {
    checkedOpenAiPolicy(policy);
    checkPaidTransport(key, transport, openAiConfigurationError);
    this.#policy = policy;
    this.#key = key;
    this.#transport = transport;
  }

  async generate(
    request: OpenAiPrepared,
    signal: AbortSignal,
    accounting: OpenAiAccounting,
    guard: OpenAiSendGuard,
  ) {
    checkedOpenAiPrepared(request, this.#policy);
    const binding = beginPaidDispatch(
      attempted,
      request,
      signal,
      accounting,
      guard,
      openAiConfigurationError,
    );
    const received = await this.receive(request, signal, accounting, guard, binding);

    // Run the existing grounding/Russian validators after usage accounting. Never
    // translate, repair, retry, publish or persist a reply inside this adapter.
    return { ...validateOpenAiPreparedReply(request, this.#policy, received.value), usage: received.usage };
  }

  private receive(
    request: OpenAiPrepared,
    signal: AbortSignal,
    accounting: OpenAiAccounting,
    guard: OpenAiSendGuard,
    binding: OpenAiAccountingBinding,
  ): Promise<{ value: unknown; usage: OpenAiUsage }> {
    const policy = this.#policy;

    return receivePaidResponse(
      signal,
      policy,
      { binding, accounting, guard },
      {
        dispatch: (dispatchSignal, check) =>
          this.#transport.sendGuarded(
            OPENAI_ENDPOINT,
            paidRequestInit(dispatchSignal, this.#key, request.body),
            check,
          ),
        acceptsModel: (model) => model === policy.model,
        normalizeUsage: (raw) => observeOpenAiUsage(raw, request.reserve, policy),
      },
    );
  }
}
