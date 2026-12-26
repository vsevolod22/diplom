import type { OpenAiPolicy } from './openai-policy.js';
import type { ModuleApiPolicy } from './moduleapi-policy.js';
import { object } from './response.js';

type Policy = OpenAiPolicy | ModuleApiPolicy;
export type TokenReserve = Readonly<{ input: number; output: number; costMicros: number }>;
export type TokenUsage<Source extends string> = Readonly<{
  normal: boolean;
  input?: number;
  output?: number;
  costMicros?: number;
  source: Source;
}>;

const TOKEN_CEILING = 1_048_576;
const token = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= TOKEN_CEILING;

function validDetails(
  value: unknown,
  total: number,
  keys: readonly string[],
  zeroKeys: readonly string[],
): boolean {
  if (value === undefined || value === null) {
    return true;
  }

  return (
    object(value) &&
    Object.keys(value).every(
      (key) =>
        keys.includes(key) &&
        token(value[key]) &&
        (value[key] as number) <= total &&
        (!zeroKeys.includes(key) || value[key] === 0),
    )
  );
}

function textTokensOnly(usage: Record<string, unknown>, input: number, output: number) {
  return (
    Object.keys(usage).every((key) =>
      [
        'prompt_tokens',
        'completion_tokens',
        'total_tokens',
        'prompt_tokens_details',
        'completion_tokens_details',
      ].includes(key),
    ) &&
    validDetails(usage.prompt_tokens_details, input, ['cached_tokens', 'audio_tokens'], ['audio_tokens']) &&
    validDetails(
      usage.completion_tokens_details,
      output,
      ['reasoning_tokens', 'audio_tokens', 'accepted_prediction_tokens', 'rejected_prediction_tokens'],
      ['audio_tokens', 'accepted_prediction_tokens', 'rejected_prediction_tokens'],
    )
  );
}

// Each adapter owns its observation registry. A matching price or reserve cannot
// make an object issued by another adapter valid for settlement.
export function createTokenMeter<P extends Policy, Source extends string>(
  source: Source,
  checkPolicy: (policy: P) => void,
  configurationError: () => Error,
) {
  type Usage = TokenUsage<Source>;
  const observations = new WeakMap<Usage, { policyVersion: string; reserve: TokenReserve }>();

  function check(usage: Usage, reserve: TokenReserve, policy: P): void {
    checkPolicy(policy);
    const origin = observations.get(usage);

    if (
      !origin ||
      origin.policyVersion !== policy.version ||
      origin.reserve.input !== reserve.input ||
      origin.reserve.output !== reserve.output ||
      origin.reserve.costMicros !== reserve.costMicros
    ) {
      throw configurationError();
    }
  }

  // Integer microUSD per million tokens, with a single ceiling on the sum.
  // Cached input is charged in full; output already includes reasoning.
  function estimate(input: number, output: number, policy: P): number {
    checkPolicy(policy);

    if (!token(input) || !token(output)) {
      throw configurationError();
    }

    const numerator =
      BigInt(input) * BigInt(policy.inputPriceMicrosPerMillion) +
      BigInt(output) * BigInt(policy.outputPriceMicrosPerMillion);
    const cost = (numerator + 999_999n) / 1_000_000n;

    if (cost > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw configurationError();
    }

    return Number(cost);
  }

  function reserve(input: number, policy: P): TokenReserve {
    checkPolicy(policy);

    if (!token(input) || input < 1 || input > policy.inputTokens) {
      throw configurationError();
    }

    const costMicros = estimate(input, policy.outputTokens, policy);

    if (policy.monetaryLimit !== 'uncapped' && costMicros > policy.requestBudgetMicros) {
      throw configurationError();
    }

    return Object.freeze({ input, output: policy.outputTokens, costMicros });
  }

  function observe(usage: unknown, reservation: TokenReserve, policy: P): Usage {
    checkPolicy(policy);
    const observed = (value: Usage): Usage => {
      const result = Object.freeze(value);
      observations.set(result, { policyVersion: policy.version, reserve: Object.freeze({ ...reservation }) });

      return result;
    };

    if (!object(usage)) {
      return observed({ normal: false, source });
    }

    const input = token(usage.prompt_tokens) ? usage.prompt_tokens : undefined;
    const output = token(usage.completion_tokens) ? usage.completion_tokens : undefined;
    // Each dimension is bounded. Applying the same ceiling to the sum would discard overages.
    const consistent = input !== undefined && output !== undefined && usage.total_tokens === input + output;

    // Every prepared request is nonempty. Zero prompt tokens leave the liability unknown.
    if (!consistent || input === 0) {
      return observed({ normal: false, source });
    }

    const costMicros = estimate(input, output, policy);

    return observed({
      normal:
        textTokensOnly(usage, input, output) &&
        input <= reservation.input &&
        output <= reservation.output &&
        costMicros <= reservation.costMicros &&
        (policy.monetaryLimit === 'uncapped' || costMicros <= policy.requestBudgetMicros),
      input,
      output,
      costMicros,
      source,
    });
  }

  return { check, estimate, reserve, observe };
}
