import { SummaryError } from './llmSummaryDiagnostics';

export { SummaryError };
export {
  summaryDiagnosticFromHeaders,
  summaryHttpError,
  type SummaryFailureDiagnostic,
} from './llmSummaryDiagnostics';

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
