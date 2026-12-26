import { HttpException } from '@nestjs/common';
import type { ModuleApiProvider } from './moduleapi-provider.js';
import type { OpenAiProvider } from './openai-provider.js';
import type { BoundReservation } from './paid-accounting.js';
import type { PaidAccounting, PaidSendGuard } from './paid-dispatch.js';
import type { PaidPreparedRequest } from './paid-prepared-request.js';
import { configError } from './openrouter-provider.js';
import type { ChatReceipt } from './provider-browser-contract.js';
import type { RuntimeAttempt } from './provider-runtime-contract.js';
import { quotaUnavailable } from './quota-policy.js';

// Active attempts keep their old limit across configuration and provider changes.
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

export type PaidResult = Awaited<ReturnType<OpenAiProvider['generate'] | ModuleApiProvider['generate']>>;
type PaidUsage = PaidResult['usage'];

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
type PaidAdapter<U extends PaidUsage> = {
  generate(
    request: PaidPreparedRequest,
    signal: AbortSignal,
    accounting: PaidAccounting<U>,
    guard: PaidSendGuard,
  ): Promise<PaidResult>;
};

export function paidAttempt<T, U extends PaidUsage>(
  id: string,
  bound: BoundReservation<U>,
  prepared: PaidPreparedRequest,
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
