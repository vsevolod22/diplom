import { createHash } from 'node:crypto';
import type { ModuleApiQuotaContext } from './moduleapi-accounting.js';
import type { ModuleApiUsage } from './moduleapi-usage.js';
import type { OpenAiQuotaContext } from './openai-accounting.js';
import type { OpenAiUsage } from './openai-usage.js';
import type { PreparedRequest } from './prepared-request.js';
import {
  MAX_OBSERVATION_COST_MICROS,
  integer,
  quotaUnavailable,
  type QuotaPolicy,
  type UsageObservation,
} from './quota-policy.js';

export type QuotaBindings = {
  subject: string;
  scanId: string;
  reportVersion: string;
  policyVersion: string;
  requestHash: string;
};
export type PaidContext = OpenAiQuotaContext | ModuleApiQuotaContext;
export type PaidUsage = OpenAiUsage | ModuleApiUsage;
export type FreeKind = 'free' | 'translation';
export type AttemptRow = {
  state: string;
  expires: number;
  reserve_input: number;
  reserve_output: number;
  reserve_cost: number;
  receipt: string | null;
  user_key: string;
  scan_key: string;
  report_hash: string;
  policy_hash: string;
  request_hash: string;
  quota_policy: string;
};
export type MatchesAttempt = (row: AttemptRow) => boolean;
export type Charge = {
  normal: boolean;
  row: AttemptRow;
  input: number | undefined;
  output: number | undefined;
  cost: number | undefined;
};

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const userKey = (subject: string) => hash(subject);
export const scanKey = (subject: string, scanId: string) => hash(JSON.stringify([subject, scanId]));

export function validateBinding(binding: QuotaBindings) {
  if (
    !binding.subject ||
    binding.subject.length > 200 ||
    !binding.scanId ||
    binding.scanId.length > 200 ||
    ![binding.reportVersion, binding.policyVersion, binding.requestHash].every((v) =>
      /^[a-f0-9]{64}$/.test(v),
    )
  ) {
    throw quotaUnavailable();
  }
}

export function bindingValues(binding: QuotaBindings) {
  return [
    userKey(binding.subject),
    scanKey(binding.subject, binding.scanId),
    binding.reportVersion,
    binding.policyVersion,
    binding.requestHash,
  ] as const;
}

export function matchesFree(row: AttemptRow): boolean {
  if (row.reserve_cost !== 0) {
    return false;
  }

  const snapshot = JSON.parse(row.quota_policy);

  return !Object.hasOwn(snapshot, 'paidAccounting') && !Object.hasOwn(snapshot, 'translationAccounting');
}

// A translation handle retains its original keys for dispatch, compensation and settlement.
export function translationMatcher(
  binding: QuotaBindings,
  request: PreparedRequest,
  snapshot: string,
): MatchesAttempt {
  const owner = userKey(binding.subject);
  const target = scanKey(binding.subject, binding.scanId);

  return (row) =>
    row.quota_policy === snapshot &&
    row.user_key === owner &&
    row.scan_key === target &&
    row.request_hash === binding.requestHash &&
    row.policy_hash === binding.policyVersion &&
    row.report_hash === binding.reportVersion &&
    row.reserve_input === request.reserve.input &&
    row.reserve_output === request.reserve.output &&
    row.reserve_cost === 0;
}

export function paidMatcher(context: PaidContext, snapshot: string): MatchesAttempt {
  const binding = context.binding;

  return (row) =>
    row.quota_policy === snapshot &&
    row.user_key === userKey(binding.subject) &&
    row.scan_key === scanKey(binding.subject, binding.scanId) &&
    row.report_hash === binding.reportVersion &&
    row.policy_hash === binding.policyVersion &&
    row.request_hash === binding.requestHash &&
    row.reserve_input === context.reserve.input &&
    row.reserve_output === context.reserve.output &&
    row.reserve_cost === context.reserve.costMicros;
}

// The receipt identifies the original observation, before any overage floors or policy checks.
export function paidReceipt(context: PaidContext, observation: PaidUsage): string {
  return hash(
    JSON.stringify([
      context.accounting,
      observation.source,
      observation.normal,
      observation.input ?? null,
      observation.output ?? null,
      observation.costMicros ?? null,
    ]),
  );
}

export function freeReceipt(observation: UsageObservation, kind: FreeKind) {
  const supplementalCost = kind === 'translation' ? observation.reportedCostMicros : undefined;

  if (supplementalCost !== undefined && (supplementalCost <= 0 || observation.costMicros !== undefined)) {
    throw quotaUnavailable();
  }

  const reportedCost = supplementalCost ?? observation.costMicros;
  const receipt = hash(
    JSON.stringify([
      observation.normal,
      observation.input ?? null,
      observation.output ?? null,
      reportedCost ?? null,
    ]),
  );

  return { receipt, reportedCost };
}

// An entirely unknown observation leaves the dispatch untouched.
function charge(
  row: AttemptRow,
  normal: boolean,
  input: number | undefined,
  output: number | undefined,
  cost: number | undefined,
): Charge | undefined {
  if (!normal && input === undefined && output === undefined && cost === undefined) {
    return undefined;
  }

  return { normal, row, input, output, cost };
}

// Apply the reservation floor when binding the update. A known overage remains
// a liability even when it exceeds the policy's settlement ceiling.
export function chargeAmounts({ normal, row, input, output, cost }: Charge) {
  if (normal && input !== undefined && output !== undefined && cost !== undefined) {
    return [input, output, cost] as const;
  }

  return [
    Math.max(row.reserve_input, input ?? 0),
    Math.max(row.reserve_output, output ?? 0),
    Math.max(row.reserve_cost, cost ?? 0),
  ] as const;
}

export function paidCharge(row: AttemptRow, observation: PaidUsage, quota: QuotaPolicy): Charge | undefined {
  const input = observation.input === undefined ? undefined : integer(observation.input, 1_048_576);
  const output = observation.output === undefined ? undefined : integer(observation.output, 1_048_576);
  const cost =
    observation.costMicros === undefined
      ? undefined
      : integer(observation.costMicros, Number.MAX_SAFE_INTEGER);
  const normal =
    observation.normal &&
    input !== undefined &&
    output !== undefined &&
    cost !== undefined &&
    input <= row.reserve_input &&
    output <= row.reserve_output &&
    cost <= row.reserve_cost &&
    input <= quota.observationTokens &&
    output <= quota.observationTokens &&
    cost <= quota.observationCostMicros;

  return charge(row, normal, input, output, cost);
}

export function freeCharge(
  row: AttemptRow,
  observation: UsageObservation,
  reportedCost: number | undefined,
  policy: QuotaPolicy,
  kind: FreeKind,
): Charge | undefined {
  const input =
    observation.input === undefined ? undefined : integer(observation.input, policy.observationTokens);
  const output =
    observation.output === undefined ? undefined : integer(observation.output, policy.observationTokens);
  const cost =
    reportedCost === undefined
      ? undefined
      : integer(
          reportedCost,
          kind === 'translation' ? MAX_OBSERVATION_COST_MICROS : policy.observationCostMicros,
        );
  const normal =
    observation.normal &&
    input !== undefined &&
    output !== undefined &&
    cost === 0 &&
    input <= row.reserve_input &&
    output <= row.reserve_output;

  return charge(row, normal, input, output, normal ? 0 : cost);
}
