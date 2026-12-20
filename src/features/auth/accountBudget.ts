import { z } from 'zod';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';

const micros = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const lifetimeBudget = z
  .strictObject({
    limitMicros: micros.min(1).max(1_000_000_000),
    usedMicros: micros,
    heldMicros: micros,
    remainingMicros: micros,
  })
  .refine((budget) => {
    const remaining = BigInt(budget.limitMicros) - BigInt(budget.usedMicros) - BigInt(budget.heldMicros);

    return BigInt(budget.remainingMicros) === (remaining > 0n ? remaining : 0n);
  });

/** Account API contract; scan/day counters and consent metadata are not account snapshots. */
export const accountBudgetSchema = z.discriminatedUnion('available', [
  z.strictObject({ subject: z.string().min(1), available: z.literal(true), lifetimeBudget }),
  z.strictObject({
    subject: z.string().min(1),
    available: z.literal(false),
    reason: z.literal('unavailable'),
  }),
]);

export type AccountBudgetSnapshot = {
  // Capture when starting an authenticated account read, never when its response arrives.
  session: ReturnType<typeof scanSession>;
  data: unknown;
};

export function currentAccountBudget(
  snapshot: AccountBudgetSnapshot | undefined,
  subject: string,
  session: ReturnType<typeof scanSession>,
) {
  if (
    !snapshot ||
    !subject ||
    session.subject !== subject ||
    snapshot.session.subject !== subject ||
    snapshot.session.generation !== session.generation
  ) {
    return null;
  }

  const parsed = accountBudgetSchema.safeParse(snapshot.data);

  return parsed.success && parsed.data.subject === subject ? parsed.data : null;
}

export function formatBudgetUsd(value: number) {
  const amount = BigInt(value);
  const fraction = (amount % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');

  return `$${amount / 1_000_000n}${fraction ? `.${fraction}` : ''}`;
}

// Fixed internal equivalence, not a live exchange rate or a payment balance.
export function approximateBudgetRub(micros: number) {
  const value = (micros / 1_000_000) * 150;

  if (value > 0 && value < 0.01) {
    return '≈ < 0,01 ₽';
  }

  return `≈ ${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value)} ₽`;
}

export type AccountBudget = z.infer<typeof lifetimeBudget>;
export function budgetSegments(budget: AccountBudget) {
  const used = Math.min(budget.usedMicros, budget.limitMicros);
  const held = Math.min(budget.heldMicros, budget.limitMicros - used);

  return {
    used: (used / budget.limitMicros) * 100,
    held: (held / budget.limitMicros) * 100,
    remaining: (budget.remainingMicros / budget.limitMicros) * 100,
  };
}

export function createAccountBudgetClient(session = scanSession(), fetcher: typeof fetch = fetch) {
  const current = () => {
    const now = scanSession();

    return !!session.subject && now.subject === session.subject && now.generation === session.generation;
  };
  async function get(signal: AbortSignal): Promise<AccountBudgetSnapshot> {
    const unavailable = () => new Error('Лимиты ИИ временно недоступны');

    if (!current() || signal.aborted) {
      throw unavailable();
    }

    const controller = new AbortController();
    const abort = () => controller.abort();
    const unsubscribe = subscribeScanSession(abort);
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 15_000);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const stopped = new Promise<never>((_, reject) => {
      controller.signal.addEventListener(
        'abort',
        () => {
          void reader?.cancel().catch(() => {});
          reject(unavailable());
        },
        { once: true },
      );
    });
    const operation = async () => {
      // Match the existing auth client's cookie-only, non-caching, no-redirect transport.
      const response = await fetcher('/api/v1/auth/ai-usage', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      });

      if (
        !current() ||
        controller.signal.aborted ||
        response.status !== 200 ||
        response.redirected ||
        !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')
      ) {
        void response.body?.cancel().catch(() => {});
        throw unavailable();
      }

      const length = response.headers.get('content-length');

      if (length !== null && (!/^\d+$/.test(length) || Number(length) > 8192)) {
        void response.body?.cancel().catch(() => {});
        throw unavailable();
      }

      reader = response.body?.getReader();

      if (!reader) {
        throw unavailable();
      }

      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const part = await reader.read();

        if (!current() || controller.signal.aborted) {
          throw unavailable();
        }

        if (part.done) {
          break;
        }

        size += part.value.byteLength;

        if (size > 8192) {
          throw unavailable();
        }

        chunks.push(part.value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const data = accountBudgetSchema.parse(
        JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
      );

      if (!current() || controller.signal.aborted || data.subject !== session.subject) {
        throw unavailable();
      }

      return { session, data };
    };
    try {
      return await Promise.race([operation(), stopped]);
    } catch {
      throw unavailable();
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      unsubscribe();
      controller.abort();
      void reader?.cancel().catch(() => {});
    }
  }

  return { current, get };
}
