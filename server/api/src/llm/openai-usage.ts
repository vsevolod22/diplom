import { OPENAI_COST_BASIS } from './openai-cost-basis.js';
import { checkedOpenAiPolicy, openAiConfigurationError, type OpenAiPolicy } from './openai-policy.js';
import { createTokenMeter, type TokenReserve, type TokenUsage } from './paid-token-usage.js';

const meter = createTokenMeter(OPENAI_COST_BASIS, checkedOpenAiPolicy, openAiConfigurationError);
export type OpenAiReserve = TokenReserve;
export type OpenAiUsage = TokenUsage<typeof OPENAI_COST_BASIS>;

export function checkedOpenAiUsage(usage: OpenAiUsage, reserve: OpenAiReserve, policy: OpenAiPolicy): void {
  meter.check(usage, reserve, policy);
}

export function estimateOpenAiCost(input: number, output: number, policy: OpenAiPolicy): number {
  return meter.estimate(input, output, policy);
}

export function openAiReserve(input: number, policy: OpenAiPolicy): OpenAiReserve {
  return meter.reserve(input, policy);
}

export function observeOpenAiUsage(
  usage: unknown,
  reserve: OpenAiReserve,
  policy: OpenAiPolicy,
): OpenAiUsage {
  return meter.observe(usage, reserve, policy);
}
