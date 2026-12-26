import { createHash } from 'node:crypto';

export type PaidPrompts = Readonly<{ summary: string; chat: string }>;
export type PaidLimits = {
  inputPriceMicrosPerMillion: number;
  outputPriceMicrosPerMillion: number;
  timeoutMs: number;
  requestBytes: number;
  responseBytes: number;
  inputTokens: number;
  outputTokens: number;
  findings: number;
};

// Each adapter specifies whether monetaryLimit is required, optional or absent.
export const POLICY_FIELDS = Object.freeze([
  'enabled',
  'model',
  'revision',
  'routingApproved',
  'retention',
  'inputPriceMicrosPerMillion',
  'outputPriceMicrosPerMillion',
  'requestBudgetMicros',
]);
export const LIMIT_FIELDS = Object.freeze([
  'timeoutMs',
  'requestBytes',
  'responseBytes',
  'inputTokens',
  'outputTokens',
  'findings',
]);

const positive = (value: unknown, max: number) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= max;

export function validPaidLimits(
  config: Record<string, unknown>,
): config is Record<string, unknown> & PaidLimits {
  return (
    positive(config.inputPriceMicrosPerMillion, 1_000_000_000) &&
    positive(config.outputPriceMicrosPerMillion, 1_000_000_000) &&
    (config.monetaryLimit === 'uncapped'
      ? config.requestBudgetMicros === null
      : positive(config.requestBudgetMicros, 1_000_000)) &&
    positive(config.timeoutMs, 90_000) &&
    positive(config.requestBytes, 262_144) &&
    positive(config.responseBytes, 65_536) &&
    positive(config.inputTokens, 65_536) &&
    positive(config.outputTokens, 4096) &&
    positive(config.findings, 1000)
  );
}

export function validPaidPromptText(prompts: PaidPrompts): boolean {
  return [prompts.summary, prompts.chat].every(
    (text) =>
      typeof text === 'string' &&
      !!text.trim() &&
      Buffer.byteLength(text) <= 16_384 &&
      // eslint-disable-next-line no-control-regex -- Reject NUL in server-authored prompts intentionally.
      !/[\u0000\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text),
  );
}

export const policyHash = (value: string) => createHash('sha256').update(value).digest('hex');
