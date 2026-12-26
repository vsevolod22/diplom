import { createHash } from 'node:crypto';
import { HttpException, ServiceUnavailableException } from '@nestjs/common';

export type Vector = Readonly<{ input: number; output: number; costMicros: number }>;
export type UsageObservation = Readonly<{
  normal: boolean;
  input?: number;
  output?: number;
  costMicros?: number;
  // Exact provider fee outside the legacy observation bounds; translation faults only.
  reportedCostMicros?: number;
}>;
export type MonetaryLimit = 'capped' | 'uncapped';
export type LimitVector = Readonly<{ input: number; output: number; costMicros: number | null }>;
// Technical arithmetic/observation bound: two token ceilings at the maximum
// supported integer rate. This is NOT an admission budget or an unlimited sentinel.
export const MAX_OBSERVATION_COST_MICROS = 2_097_152_000;
export type QuotaPolicy = Readonly<
  {
    revision: string;
    version: string;
    warningPercent: number;
    requestInput: number;
    // Account-wide budget, separate from capped per-request/daily monetary contracts.
    lifetimeUserCostMicros?: number;
    observationTokens: number;
    observationCostMicros: number;
    receiptMs: number;
    replayDays: number;
    maxRows: number;
    dbBytes: number;
    diskHeadroomBytes: number;
    busyMs: number;
    cleanupBatch: number;
  } & (
    | { monetaryLimit?: 'capped'; user: Vector; scan: Vector }
    | {
        monetaryLimit: 'uncapped';
        user: LimitVector & { costMicros: null };
        scan: LimitVector & { costMicros: null };
      }
  )
>;

export function sameVector(a: Vector, b: Vector) {
  return a.input === b.input && a.output === b.output && a.costMicros === b.costMicros;
}

function quotaVersion(settings: Omit<QuotaPolicy, 'version'>) {
  return createHash('sha256').update(JSON.stringify(settings)).digest('hex');
}

// Keep the approval independent of subsequent changes to the caller's policy.
export function freezeQuota(quota: QuotaPolicy): QuotaPolicy {
  // Preserve the mode read before copying caller-owned properties.
  void quota.monetaryLimit;
  const copy = { ...quota };
  copy.user = Object.freeze({ ...quota.user });
  copy.scan = Object.freeze({ ...quota.scan });

  return Object.freeze(copy);
}

export function quotaCoversRequest(
  quota: QuotaPolicy,
  provider: { inputTokens: number; outputTokens: number; timeoutMs: number },
  requestCost: () => number,
) {
  const { version, ...settings } = quota;

  if (quotaVersion(settings) !== version) {
    return false;
  }

  for (const scope of [quota.user, quota.scan]) {
    if (
      integer(scope.input) === 0 ||
      integer(scope.output) === 0 ||
      (quota.monetaryLimit !== 'uncapped' && integer(scope.costMicros, 1_000_000) === 0)
    ) {
      return false;
    }
  }

  return !(
    integer(quota.requestInput, 65_536) < provider.inputTokens ||
    integer(quota.observationTokens, 1_048_576) < Math.max(provider.inputTokens, provider.outputTokens) ||
    integer(quota.observationCostMicros, MAX_OBSERVATION_COST_MICROS) < requestCost() ||
    integer(quota.receiptMs, 300_000) <= provider.timeoutMs
  );
}

// Legacy absence means an explicitly configured finite cap, never uncapped.
export function checkedQuotaMonetaryPolicy(policy: QuotaPolicy): void {
  if (
    policy.lifetimeUserCostMicros !== undefined &&
    (policy.monetaryLimit !== 'uncapped' || integer(policy.lifetimeUserCostMicros) < 1)
  ) {
    throw quotaUnavailable();
  }

  if (policy.monetaryLimit === 'uncapped') {
    if (policy.user.costMicros !== null || policy.scan.costMicros !== null) {
      throw quotaUnavailable();
    }
  } else {
    if (policy.monetaryLimit !== undefined && policy.monetaryLimit !== 'capped') {
      throw quotaUnavailable();
    }

    integer(policy.user.costMicros, 1_000_000);
    integer(policy.scan.costMicros, 1_000_000);
  }
}
export const DAY = 86400000;
export const quotaUnavailable = () => new ServiceUnavailableException({ errorCode: 'LLM_QUOTA_UNAVAILABLE' });
export type AdmissionSignal = Readonly<
  | {
      scope: 'user' | 'scan';
      dimension: keyof Vector;
      reason: 'insufficient';
      required: number;
      remaining: number;
    }
  | { scope: 'user' | 'scan'; dimension: 'all'; reason: 'policy_fault' }
>;
export type QuotaAdmission = Readonly<
  | { status: 'unavailable' }
  | { status: 'fits' | 'insufficient' | 'policy_fault'; reserve: Vector; signals: readonly AdmissionSignal[] }
>;
// Only factory-created refusals can pass metadata through the HTTP filter. Never
// echo arbitrary HttpException bodies, provider diagnostics or client accounting.
const denials = new WeakMap<object, QuotaAdmission>();
export const quotaDenial = (error: unknown): QuotaAdmission | undefined =>
  error !== null && typeof error === 'object' ? denials.get(error) : undefined;
export function quotaExceeded(admission: QuotaAdmission): HttpException {
  const error = new HttpException({ errorCode: 'LLM_QUOTA_EXCEEDED' }, 429);
  denials.set(error, admission);

  return error;
}
export function integer(value: unknown, max = 1_000_000_000): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) {
    throw quotaUnavailable();
  }

  return value;
}
// JSON numbers are converted to an exact six-place product currency, never rounded down.
export function usdMicros(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    return undefined;
  }

  const text = String(value);

  if (!/^(?:0|1)(?:\.\d{1,6})?$/.test(text)) {
    return undefined;
  }

  const [whole, fraction = ''] = text.split('.');

  return Number(whole) * 1_000_000 + Number(fraction.padEnd(6, '0'));
}
// Take the numeric token from JSON.parse, before its number value can lose precision.
export function wireUsdMicros(source: string | undefined): number | undefined {
  if (source === undefined) {
    return undefined;
  }

  const [mantissa, exponent = '0'] = source.split(/[eE]/);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = (whole + fraction).replace(/^-?0*/, '');

  if (!digits) {
    return 0;
  }

  if (mantissa.startsWith('-')) {
    return undefined;
  }

  let end = digits.length;
  while (digits[end - 1] === '0') {
    end--;
  }
  const scale = Number(exponent) + 6 - fraction.length + (digits.length - end);

  if (!Number.isSafeInteger(scale) || scale < 0 || end + scale > String(MAX_OBSERVATION_COST_MICROS).length) {
    return undefined;
  }

  const micros = Number(digits.slice(0, end)) * 10 ** scale;

  return micros <= MAX_OBSERVATION_COST_MICROS ? micros : undefined;
}
export type CappedQuotaPolicy = Extract<QuotaPolicy, { monetaryLimit?: 'capped' }>;
export function quotaPolicyFromEnvironment(
  env: NodeJS.ProcessEnv & {
    LLM_QUOTA_USER_COST_USD: string;
    LLM_QUOTA_SCAN_COST_USD: string;
    LLM_QUOTA_MONETARY_LIMIT?: 'capped';
  },
): CappedQuotaPolicy | null;
export function quotaPolicyFromEnvironment(env?: NodeJS.ProcessEnv): QuotaPolicy | null;
export function quotaPolicyFromEnvironment(env: NodeJS.ProcessEnv = process.env): QuotaPolicy | null {
  if (env.LLM_QUOTA_ENABLED !== 'true') {
    return null;
  }

  try {
    const number = (key: string, max: number, min = 0) => {
      const text = env[`LLM_QUOTA_${key}`];

      if (!text || !/^(?:0|[1-9]\d*)$/.test(text)) {
        throw quotaUnavailable();
      }

      const value = integer(Number(text), max);

      if (value < min) {
        throw quotaUnavailable();
      }

      return value;
    };
    const cost = (key: string) => {
      const text = env[`LLM_QUOTA_${key}_USD`];

      if (text === undefined || !/^(?:0|1)(?:\.\d{1,6})?$/.test(text)) {
        throw quotaUnavailable();
      }

      const value = usdMicros(Number(text));

      if (value === undefined) {
        throw quotaUnavailable();
      }

      return value;
    };
    const revision = env.LLM_QUOTA_REVISION;

    if (
      !revision ||
      revision === 'undecided' ||
      !/^[A-Za-z0-9._-]{1,80}$/.test(revision) ||
      env.LLM_QUOTA_WINDOW !== 'utc-day'
    ) {
      return null;
    }

    const mode = env.LLM_QUOTA_MONETARY_LIMIT;

    if (mode !== undefined && mode !== 'capped' && mode !== 'uncapped') {
      return null;
    }

    const lifetime = env.LLM_QUOTA_LIFETIME_USER_COST_MICROS;

    if (lifetime !== undefined && mode !== 'uncapped') {
      return null;
    }

    if (
      mode === 'uncapped' &&
      (env.LLM_QUOTA_USER_COST_USD !== undefined || env.LLM_QUOTA_SCAN_COST_USD !== undefined)
    ) {
      return null;
    }

    const scope = <T extends number | null>(key: string, costMicros: T) =>
      Object.freeze({
        input: number(`${key}_INPUT`, 1e9),
        output: number(`${key}_OUTPUT`, 1e9),
        costMicros,
      });
    const scopes =
      mode === 'uncapped'
        ? { monetaryLimit: 'uncapped' as const, user: scope('USER', null), scan: scope('SCAN', null) }
        : {
            ...(mode === 'capped' ? { monetaryLimit: 'capped' as const } : {}),
            user: scope('USER', cost('USER_COST')),
            scan: scope('SCAN', cost('SCAN_COST')),
          };
    // A micro-unit technical bound avoids conflating uncapped spend with a dollar
    // budget. The old USD observation field remains valid for existing configs.
    const micros = env.LLM_QUOTA_OBSERVATION_COST_MICROS;

    if (
      (micros !== undefined && env.LLM_QUOTA_OBSERVATION_COST_USD !== undefined) ||
      (mode === 'uncapped' && micros === undefined)
    ) {
      return null;
    }

    const observationCostMicros =
      micros === undefined
        ? cost('OBSERVATION_COST')
        : number('OBSERVATION_COST_MICROS', MAX_OBSERVATION_COST_MICROS, 1);
    const settings = {
      revision,
      ...scopes,
      ...(lifetime !== undefined
        ? { lifetimeUserCostMicros: number('LIFETIME_USER_COST_MICROS', 1_000_000_000, 1) }
        : {}),
      warningPercent: number('WARNING_PERCENT', 80, 80),
      requestInput: number('REQUEST_INPUT', 65536, 1025),
      observationTokens: number('OBSERVATION_TOKENS', 1048576, 65536),
      observationCostMicros,
      receiptMs: number('RECEIPT_MS', 300000, 30000),
      replayDays: number('REPLAY_DAYS', 7, 7),
      maxRows: number('MAX_ROWS', 100000, 2),
      dbBytes: number('DB_BYTES', 67108864, 1048576),
      diskHeadroomBytes: number('DISK_HEADROOM_BYTES', 268435456, 134217728),
      busyMs: number('BUSY_MS', 1000, 1),
      cleanupBatch: number('CLEANUP_BATCH', 256, 1),
    };

    if (settings.dbBytes % 4096 !== 0 || settings.observationCostMicros === 0) {
      return null;
    }

    return Object.freeze({
      ...settings,
      version: quotaVersion(settings),
    });
  } catch {
    return null;
  }
}

export function usageObservation(
  usage: unknown,
  reserve: Vector,
  policy: QuotaPolicy,
  wireCost?: { micros: number | undefined },
): UsageObservation {
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) {
    return { normal: false };
  }

  const data = usage as Record<string, unknown>;
  const token = (value: unknown) =>
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= policy.observationTokens
      ? value
      : undefined;
  const input = token(data.prompt_tokens),
    output = token(data.completion_tokens);
  const legacyCost = usdMicros(data.cost);
  // Keep the legacy cost field bounded; translation can retain a separately proven fee.
  const cost = wireCost ? wireCost.micros : legacyCost;
  const costMicros =
    cost !== undefined && cost === legacyCost && cost <= policy.observationCostMicros ? cost : undefined;
  const consistent =
    data.total_tokens === undefined ||
    (input !== undefined && output !== undefined && data.total_tokens === input + output);
  // Contradictory total tokens make both token observations untrusted, not a refund.
  const knownInput = consistent ? input : undefined,
    knownOutput = consistent ? output : undefined;

  return Object.freeze({
    normal:
      knownInput !== undefined &&
      knownOutput !== undefined &&
      costMicros === 0 &&
      knownInput <= reserve.input &&
      knownOutput <= reserve.output,
    input: knownInput,
    output: knownOutput,
    costMicros,
    ...(wireCost && cost !== undefined && costMicros === undefined ? { reportedCostMicros: cost } : {}),
  });
}
