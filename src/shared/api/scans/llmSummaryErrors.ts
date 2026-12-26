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

export function isUnsupportedSummaryReport(error: unknown): boolean {
  return error instanceof SummaryError && error.code === 'LLM_SUMMARY_UNSUPPORTED_REPORT';
}

export function summaryErrorMessage(error: unknown): string {
  if (isUnsupportedSummaryReport(error)) {
    return 'ИИ-разбор недоступен для этого формата. Откройте «Находки и исправления».';
  }

  const code = error instanceof SummaryError ? error.code : '';

  if (code === 'LLM_NO_EVIDENCE') {
    return 'Для разбора недостаточно находок. Это не означает, что образ безопасен.';
  }

  if (code === 'LLM_CONSENT_REQUIRED') {
    return 'Согласие на ИИ-разбор не подтверждено. Проверьте настройки аккаунта.';
  }

  if (code === 'LLM_STALE_POLICY') {
    return 'Условия ИИ-разбора изменились. Нужно новое согласие.';
  }

  if (code === 'LLM_STALE_REPORT') {
    return 'Версия отчёта изменилась. Откройте актуальный отчёт.';
  }

  if (code === 'STALE') {
    return 'Отчёт или условия разбора изменились.';
  }

  if (code === 'LLM_HISTORY_CONFLICT') {
    return 'Разбор не сохранён: история изменилась или другой запрос ещё выполняется.';
  }

  if (code === 'LLM_HISTORY_CAPACITY') {
    return 'Хранилище ИИ-разборов заполнено. Обратитесь к оператору.';
  }

  if (code === 'LLM_CONTEXT_LIMIT') {
    return 'Находки не помещаются в контекст модели. Обратитесь к оператору.';
  }

  if (code === 'LLM_QUOTA_EXCEEDED') {
    return 'Локальная квота ИИ не допускает новый разбор.';
  }

  if (code === 'LLM_QUOTA_UNAVAILABLE') {
    return 'Не удалось проверить учёт ИИ. Остаток неизвестен.';
  }

  const diagnostic = error instanceof SummaryError ? error.diagnostic : undefined;

  if (diagnostic?.providerStatus === 429 || code === 'LLM_PROVIDER_RATE_LIMITED') {
    return 'Провайдер ИИ ограничил запрос. Это не означает, что бюджет аккаунта исчерпан. Попробуйте позже.';
  }

  if (['LLM_CAPACITY', 'LLM_BUDGET_EXCEEDED'].includes(code)) {
    return 'ИИ-разбор временно недоступен. Попробуйте позже.';
  }

  if (['TIMEOUT', 'LLM_REQUEST_ABORTED', 'LLM_PROVIDER_TIMEOUT'].includes(code)) {
    return 'Ответ ИИ не пришёл вовремя.';
  }

  if (
    (code === 'LLM_PROVIDER_UNAVAILABLE' || code === 'LLM_INVALID_RESPONSE') &&
    diagnostic?.phase === 'content' &&
    diagnostic.reason === 'invalid_json'
  ) {
    return 'Ответ модели не удалось разобрать как JSON.';
  }

  if (code === 'LLM_INVALID_RESPONSE' || code === 'INVALID') {
    return 'Ответ ИИ не прошёл проверку.';
  }

  if (code === 'ABORTED') {
    return 'Ожидание остановлено.';
  }

  if (code === 'LLM_CONFIGURATION_UNAVAILABLE') {
    return 'ИИ-разбор не настроен. Обратитесь к оператору.';
  }

  if (code === 'SESSION') {
    return 'Сессия изменилась. Откройте отчёт заново.';
  }

  if (error instanceof SummaryError && error.httpStatus === 409) {
    return 'Не удалось сохранить разбор. Точная причина неизвестна.';
  }

  return 'Не удалось получить разбор ИИ.';
}
