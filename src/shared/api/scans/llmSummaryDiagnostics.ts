import { z } from 'zod';

// Mirror server/api/src/llm/provider-diagnostic.ts without importing backend runtime code.
const SUMMARY_FAILURE_PHASES = [
  'request',
  'connect',
  'tls',
  'dispatch_guard',
  'headers',
  'body',
  'json',
  'model',
  'envelope',
  'finish',
  'content',
  'usage',
  'accounting',
  'deadline',
  'caller_abort',
  'language',
  'grounding',
  'translation_title',
  'translation_description',
] as const;
const SUMMARY_FAILURE_REASONS = [
  'invalid_request',
  'rejected',
  'io_error',
  'timeout',
  'aborted',
  'http_error',
  'invalid_type',
  'limit',
  'invalid_json',
  'mismatch',
  'invalid_shape',
  'invalid_finish',
  'invalid_content',
  'invalid_receipt',
  'observation_failed',
  'not_russian',
  'unknown_identifier',
  'finish_length',
  'finish_content_filter',
  'finish_tool_calls',
  'finish_error',
  'finish_unknown',
  'null_mismatch',
  'unsafe_text',
  'invalid_markup',
  'identifier_mismatch',
  'nonprose_changed',
  'not_normalized',
  'invalid_link',
] as const;
// Mirror server/api/src/llm/openai-http-diagnostic.ts; never expose raw provider text.
const SUMMARY_PROVIDER_ERROR_CODES = [
  'invalid_json_schema',
  'invalid_request_error',
  'unsupported_parameter',
  'unsupported_value',
  'invalid_value',
  'context_length_exceeded',
  'model_not_found',
  'rate_limit_exceeded',
  'insufficient_quota',
  'invalid_api_key',
  'server_error',
] as const;
const SUMMARY_PROVIDER_ERROR_PARAMS = [
  'response_format',
  'response_format.type',
  'response_format.json_schema',
  'response_format.json_schema.schema',
  'response_format.json_schema.strict',
  'model',
  'messages',
  'max_completion_tokens',
  'reasoning_effort',
  'service_tier',
  'store',
  'stream',
  'n',
] as const;
// Finite server body codes relevant to summary; never display arbitrary error text.
const SUMMARY_SERVER_ERROR_CODES = [
  'LLM_UNAVAILABLE',
  'LLM_INVALID_REQUEST',
  'LLM_CONSENT_REQUIRED',
  'LLM_STALE_REPORT',
  'LLM_STALE_POLICY',
  'LLM_CONTEXT_LIMIT',
  'LLM_NO_EVIDENCE',
  'LLM_CAPACITY',
  'LLM_REQUEST_ABORTED',
  'LLM_RESPONSE_LIMIT',
  'LLM_SUMMARY_MISSING',
  'LLM_SUMMARY_UNSUPPORTED_REPORT',
  'LLM_PROVIDER_UNAVAILABLE',
  'LLM_PROVIDER_RATE_LIMITED',
  'LLM_PROVIDER_AUTH_FAILED',
  'LLM_INVALID_RESPONSE',
  'LLM_REPORT_UNAVAILABLE',
  'LLM_CONFIGURATION_UNAVAILABLE',
  'LLM_QUOTA_UNAVAILABLE',
  'LLM_QUOTA_EXCEEDED',
  'LLM_HISTORY_UNAVAILABLE',
  'LLM_HISTORY_CONFLICT',
  'LLM_HISTORY_CAPACITY',
  'SCAN_ACCESS_DENIED',
  'SCAN_ACCESS_DISABLED',
  'SCAN_NOT_FOUND',
  'INVALID_BROWSER_REQUEST',
  'UNAUTHORIZED',
  'INVALID_ORIGIN',
  'INVALID_CONTENT_TYPE',
  'AUTH_UNAVAILABLE',
] as const;
export type SummaryFailureDiagnostic = Readonly<{
  httpStatus: number;
  errorCode?: (typeof SUMMARY_SERVER_ERROR_CODES)[number];
  phase?: (typeof SUMMARY_FAILURE_PHASES)[number];
  reason?: (typeof SUMMARY_FAILURE_REASONS)[number];
  providerStatus?: number;
  providerErrorCode?: (typeof SUMMARY_PROVIDER_ERROR_CODES)[number];
  providerErrorParam?: (typeof SUMMARY_PROVIDER_ERROR_PARAMS)[number];
}>;
function summaryFailureDiagnostic(value: {
  httpStatus: number;
  errorCode?: unknown;
  phase?: unknown;
  reason?: unknown;
  providerStatus?: unknown;
  providerErrorCode?: unknown;
  providerErrorParam?: unknown;
}): SummaryFailureDiagnostic {
  const errorCode = SUMMARY_SERVER_ERROR_CODES.find((member) => member === value.errorCode);
  const phase = SUMMARY_FAILURE_PHASES.find((member) => member === value.phase);
  const reason = SUMMARY_FAILURE_REASONS.find((member) => member === value.reason);
  const providerStatus =
    phase === 'headers' &&
    reason === 'http_error' &&
    typeof value.providerStatus === 'number' &&
    Number.isInteger(value.providerStatus) &&
    value.providerStatus > 200 &&
    value.providerStatus <= 599
      ? value.providerStatus
      : undefined;
  const providerErrorCode = SUMMARY_PROVIDER_ERROR_CODES.find((member) => member === value.providerErrorCode);
  const providerErrorParam = SUMMARY_PROVIDER_ERROR_PARAMS.find(
    (member) => member === value.providerErrorParam,
  );

  return Object.freeze({
    httpStatus: value.httpStatus,
    ...(errorCode ? { errorCode } : {}),
    ...(phase && reason ? { phase, reason } : {}),
    ...(providerStatus !== undefined
      ? {
          providerStatus,
          ...(providerErrorCode ? { providerErrorCode } : {}),
          ...(providerErrorParam ? { providerErrorParam } : {}),
        }
      : {}),
  });
}

export function summaryDiagnosticFromHeaders(response: Response): SummaryFailureDiagnostic {
  const providerStatus = response.headers.get('X-LLM-Provider-Status');

  return summaryFailureDiagnostic({
    httpStatus: response.status,
    phase: response.headers.get('X-LLM-Failure-Phase'),
    reason: response.headers.get('X-LLM-Failure-Reason'),
    providerStatus:
      providerStatus !== null && /^(?:20[1-9]|2[1-9][0-9]|[3-5][0-9]{2})$/.test(providerStatus)
        ? Number(providerStatus)
        : undefined,
    providerErrorCode: response.headers.get('X-LLM-Provider-Error-Code'),
    providerErrorParam: response.headers.get('X-LLM-Provider-Error-Param'),
  });
}

export class SummaryError extends Error {
  readonly diagnostic?: SummaryFailureDiagnostic;
  constructor(
    readonly code: string,
    readonly httpStatus?: number,
    diagnostic?: SummaryFailureDiagnostic,
  ) {
    super('ИИ-сводка недоступна');
    this.diagnostic = diagnostic ? summaryFailureDiagnostic(diagnostic) : undefined;
  }
}

const errorBody = z.object({ errorCode: z.string().regex(/^[A-Z_]{1,64}$/) });

export function summaryHttpError(value: unknown, status: number, diagnostic?: SummaryFailureDiagnostic) {
  const parsed = errorBody.safeParse(value);
  const errorCode = parsed.success ? parsed.data.errorCode : undefined;

  return new SummaryError(
    errorCode ?? 'UNAVAILABLE',
    status,
    diagnostic ? summaryFailureDiagnostic({ ...diagnostic, errorCode }) : undefined,
  );
}
