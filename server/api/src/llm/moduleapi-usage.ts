import { MODULEAPI_COST_BASIS } from './moduleapi-cost-basis.js';
import {
  checkedModuleApiPolicy,
  moduleApiConfigurationError,
  type ModuleApiPolicy,
} from './moduleapi-policy.js';
import { createTokenMeter, type TokenReserve, type TokenUsage } from './paid-token-usage.js';

const meter = createTokenMeter(MODULEAPI_COST_BASIS, checkedModuleApiPolicy, moduleApiConfigurationError);
export type ModuleApiReserve = TokenReserve;
export type ModuleApiUsage = TokenUsage<typeof MODULEAPI_COST_BASIS>;

export function checkedModuleApiUsage(
  usage: ModuleApiUsage,
  reserve: ModuleApiReserve,
  policy: ModuleApiPolicy,
): void {
  meter.check(usage, reserve, policy);
}

export function estimateModuleApiCost(input: number, output: number, policy: ModuleApiPolicy): number {
  return meter.estimate(input, output, policy);
}

export function moduleApiReserve(input: number, policy: ModuleApiPolicy): ModuleApiReserve {
  return meter.reserve(input, policy);
}

export function observeModuleApiUsage(
  usage: unknown,
  reserve: ModuleApiReserve,
  policy: ModuleApiPolicy,
): ModuleApiUsage {
  return meter.observe(usage, reserve, policy);
}
