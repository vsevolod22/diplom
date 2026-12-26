import { z } from 'zod';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { BROWSER_SCANS_PATH } from './scanTransport';
import { decodeJsonChunks } from './responseBytes';

const MAX_USAGE_BYTES = 16384;
const DIMENSIONS = ['input', 'output', 'costMicros'] as const;
const SCOPES = ['user', 'scan'] as const;
const DAY_MS = 86_400_000;
type Dimension = (typeof DIMENSIONS)[number];
type ScopeName = (typeof SCOPES)[number];

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const vector = z.strictObject({ input: count, output: count, costMicros: count });
const limitVector = vector.extend({ costMicros: count.nullable() });
const lifetimeBudgetSchema = z
  .strictObject({
    limitMicros: count.min(1).max(1_000_000_000),
    usedMicros: count,
    heldMicros: count,
    remainingMicros: count,
  })
  .refine((value) => {
    // Individual safe integers can still overflow when added; compare the exact balance.
    const remaining = BigInt(value.limitMicros) - BigInt(value.usedMicros) - BigInt(value.heldMicros);

    return BigInt(value.remainingMicros) === (remaining > 0n ? remaining : 0n);
  });
export type LifetimeBudget = z.infer<typeof lifetimeBudgetSchema>;

const scopeFields = z.strictObject({
  limits: limitVector,
  used: vector,
  held: vector,
  carried: vector,
  remaining: limitVector,
  warning: z.boolean(),
  exhausted: z.boolean(),
});

type UsageScope = z.infer<typeof scopeFields>;

function balancedDimension(value: UsageScope, dimension: Dimension) {
  const total = value.used[dimension] + value.held[dimension] + value.carried[dimension];
  const limit = value.limits[dimension];

  if (!Number.isSafeInteger(total)) {
    return false;
  }

  const remaining = value.remaining[dimension];

  return limit === null ? remaining === null : remaining === Math.max(0, limit - total);
}

const scope = scopeFields.refine((value) =>
  DIMENSIONS.every((dimension) => balancedDimension(value, dimension)),
);

function lifetimeCoversUsage(lifetime: LifetimeBudget, user: UsageScope, scan: UsageScope) {
  if (lifetime.usedMicros < user.used.costMicros) {
    return false;
  }

  if (BigInt(lifetime.heldMicros) < BigInt(user.held.costMicros) + BigInt(user.carried.costMicros)) {
    return false;
  }

  // The owner's daily totals include this scan, in every accounting bucket and dimension.
  return (['used', 'held', 'carried'] as const).every((bucket) =>
    DIMENSIONS.every((dimension) => user[bucket][dimension] >= scan[bucket][dimension]),
  );
}

const binding = {
  scanId: z.string().uuid(),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  platform: z.enum(['linux/amd64', 'source']),
  reportVersion: z.string().regex(/^[a-f0-9]{64}$/),
  integrationEnabled: z.boolean(),
  quotaEnabled: z.boolean(),
};

const signalScope = z.enum(SCOPES);
const shortageSignal = z
  .strictObject({
    scope: signalScope,
    dimension: z.enum(DIMENSIONS),
    reason: z.literal('insufficient'),
    required: count,
    remaining: count,
  })
  .refine((s) => s.required > s.remaining);
const policySignal = z.strictObject({
  scope: signalScope,
  dimension: z.literal('all'),
  reason: z.literal('policy_fault'),
});
const usageSignal = z.strictObject({
  scope: signalScope,
  dimension: z.enum([...DIMENSIONS, 'all']),
  reason: z.enum(['warning', 'exhausted', 'policy_fault']),
});
const admission = z.union([
  z.strictObject({ status: z.literal('unavailable') }),
  z.strictObject({
    status: z.enum(['fits', 'insufficient', 'policy_fault']),
    reserve: z.strictObject({
      input: count.min(1025).max(65536),
      output: count.min(1).max(4096),
      costMicros: count,
    }),
    signals: z.array(z.union([shortageSignal, policySignal])).max(8),
  }),
]);
const usageWindow = z
  .strictObject({ start: count, end: count })
  .refine((v) => v.start % DAY_MS === 0 && v.end === v.start + DAY_MS && v.end <= 8_640_000_000_000_000);
const availableUsage = z.strictObject({
  ...binding,
  available: z.literal(true),
  monetaryLimit: z.enum(['capped', 'uncapped']).optional(),
  lifetimeBudget: lifetimeBudgetSchema.optional(),
  admission,
  reason: z.enum(['ready', 'warning', 'exhausted', 'policy_fault']),
  window: usageWindow,
  signals: z.array(usageSignal).max(8),
  user: scope,
  scan: scope,
});
type AvailableUsage = z.infer<typeof availableUsage>;
type Reservation = Exclude<AvailableUsage['admission'], { status: 'unavailable' }>;

function validDailyCost(cost: number | null, mode: AvailableUsage['monetaryLimit']) {
  if (mode === 'uncapped') {
    return cost === null;
  }

  // Legacy usage has no monetary mode, but still requires a numeric daily limit (possibly zero).
  return cost !== null && (mode !== 'capped' || cost > 0);
}

function validMonetaryLimits(value: AvailableUsage) {
  const lifetime = value.lifetimeBudget;

  if (
    lifetime &&
    (value.monetaryLimit !== 'uncapped' || !lifetimeCoversUsage(lifetime, value.user, value.scan))
  ) {
    return false;
  }

  if (!SCOPES.every((name) => validDailyCost(value[name].limits.costMicros, value.monetaryLimit))) {
    return false;
  }

  return (
    value.monetaryLimit !== 'uncapped' ||
    !value.signals.some((s) => s.dimension === 'costMicros' && (!lifetime || s.scope !== 'user'))
  );
}

function admissionRemaining(value: AvailableUsage, name: ScopeName, dimension: Dimension) {
  const lifetime = value.lifetimeBudget;

  if (!lifetime) {
    return value[name].remaining[dimension];
  }

  // With a lifetime budget, only the owner's monetary balance participates in admission.
  return name === 'user' && dimension === 'costMicros' ? lifetime.remainingMicros : null;
}

function expectedShortages(value: AvailableUsage, reserve: Reservation['reserve']) {
  const expected = new Map<string, number>();
  for (const name of SCOPES) {
    for (const dimension of DIMENSIONS) {
      const remaining = admissionRemaining(value, name, dimension);

      if (remaining !== null && reserve[dimension] > remaining) {
        expected.set(`${name}:${dimension}`, remaining);
      }
    }
  }

  return expected;
}

function validAdmission(value: AvailableUsage) {
  const next = value.admission;

  if (next.status === 'unavailable') {
    return true;
  }

  if (value.monetaryLimit === undefined ? next.reserve.costMicros !== 0 : next.reserve.costMicros <= 0) {
    return false;
  }

  const expected = expectedShortages(value, next.reserve);
  const shortages = next.signals.filter((s) => s.reason === 'insufficient');
  const unique = new Set(next.signals.map((s) => `${s.scope}:${s.dimension}`));

  if (unique.size !== next.signals.length || shortages.length !== expected.size) {
    return false;
  }

  for (const signal of shortages) {
    const remaining = expected.get(`${signal.scope}:${signal.dimension}`);

    if (
      remaining === undefined ||
      signal.required !== next.reserve[signal.dimension] ||
      signal.remaining !== remaining
    ) {
      return false;
    }
  }

  const fault = next.signals.some((s) => s.reason === 'policy_fault');

  return next.status === (fault ? 'policy_fault' : shortages.length ? 'insufficient' : 'fits');
}

export const usageSchema = z.discriminatedUnion('available', [
  z.strictObject({ ...binding, available: z.literal(false), reason: z.enum(['disabled', 'unavailable']) }),
  availableUsage.refine((value) => validMonetaryLimits(value) && validAdmission(value)),
]);
export type LlmUsage = z.infer<typeof usageSchema>;
/** Accounting must match the disclosed provider, monetary mode and lifetime cap exactly. */
export function usageMatchesDisclosure(
  usage: LlmUsage,
  disclosure:
    | {
        provider: 'OpenAI' | 'ModuleAPI';
        monetaryLimit: 'capped' | 'uncapped';
        lifetimeUserCostMicros?: number;
      }
    | { provider: 'OpenRouter' }
    | null,
) {
  if (!usage.available || !disclosure) {
    return false;
  }

  return disclosure.provider !== 'OpenRouter'
    ? usage.monetaryLimit === disclosure.monetaryLimit &&
        usage.lifetimeBudget?.limitMicros === disclosure.lifetimeUserCostMicros
    : usage.monetaryLimit === undefined;
}
export type UsageBinding = Pick<LlmUsage, 'scanId' | 'digest' | 'platform' | 'reportVersion'>;
export class UsageError extends Error {
  constructor() {
    super('Учёт ИИ недоступен');
  }
}

function validUsageResponse(response: Response) {
  if (
    !response.ok ||
    response.redirected ||
    !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')
  ) {
    return false;
  }

  const length = response.headers.get('content-length');

  return length === null || (/^\d+$/.test(length) && Number(length) <= MAX_USAGE_BYTES);
}

function startUsageRequest(signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const unsubscribe = subscribeScanSession(abort);
  signal.addEventListener('abort', abort, { once: true });

  if (signal.aborted) {
    abort();
  }

  const timer = setTimeout(abort, 15000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  function cancelReader() {
    void reader?.cancel().catch(() => {});
  }

  const stopped = new Promise<never>((_, reject) => {
    const stop = () => {
      cancelReader();
      reject(new UsageError());
    };
    controller.signal.addEventListener('abort', stop, { once: true });

    if (controller.signal.aborted) {
      stop();
    }
  });

  function open(response: Response) {
    reader = response.body?.getReader();

    if (!reader) {
      throw new UsageError();
    }

    return reader;
  }

  function close() {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    unsubscribe();
    controller.abort();
    cancelReader();
  }

  return { signal: controller.signal, stopped, open, close };
}

function matchesBinding(value: LlmUsage, binding: UsageBinding) {
  return (
    value.scanId === binding.scanId &&
    value.digest === binding.digest &&
    value.platform === binding.platform &&
    value.reportVersion === binding.reportVersion
  );
}

export function createUsageClient(session = scanSession(), fetcher: typeof fetch = fetch) {
  const current = () => {
    const now = scanSession();

    return !!session.subject && session.subject === now.subject && session.generation === now.generation;
  };

  async function read(
    binding: UsageBinding,
    request: ReturnType<typeof startUsageRequest>,
  ): Promise<LlmUsage> {
    const { signal } = request;
    const live = () => current() && !signal.aborted;

    if (signal.aborted) {
      throw new UsageError();
    }

    const response = await fetcher(`${BROWSER_SCANS_PATH}/${binding.scanId}/llm/usage`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });

    if (!live() || !validUsageResponse(response)) {
      void response.body?.cancel().catch(() => {});
      throw new UsageError();
    }

    const reader = request.open(response);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const part = await reader.read();

      if (!live()) {
        throw new UsageError();
      }

      if (part.done) {
        break;
      }

      size += part.value.byteLength;

      if (size > MAX_USAGE_BYTES) {
        throw new UsageError();
      }

      chunks.push(part.value);
    }

    const value = usageSchema.parse(decodeJsonChunks(chunks, size));

    if (!live() || !matchesBinding(value, binding)) {
      throw new UsageError();
    }

    return value;
  }

  async function get(binding: UsageBinding, signal: AbortSignal): Promise<LlmUsage> {
    if (!current() || !z.string().uuid().safeParse(binding.scanId).success) {
      throw new UsageError();
    }

    const request = startUsageRequest(signal);
    try {
      return await Promise.race([read(binding, request), request.stopped]);
    } catch {
      throw new UsageError();
    } finally {
      request.close();
    }
  }

  return { get, current };
}
export type UsageClient = ReturnType<typeof createUsageClient>;
