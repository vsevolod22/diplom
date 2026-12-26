import type { GitHubGenerationFailure } from './githubGenerationFailure';
import { providerFailureDetails, providerFailureSchema, type ProviderFailure } from './llmPublicContract';

export class ChatError extends Error {
  readonly providerFailure?: ProviderFailure;
  constructor(
    readonly code: string,
    providerFailure?: ProviderFailure,
    readonly generationFailure?: GitHubGenerationFailure,
    readonly failedReceipt?: { turnId: string; costMicros: number },
  ) {
    super('Чат недоступен');
    this.providerFailure =
      providerFailure === undefined ? undefined : providerFailureSchema.parse(providerFailure);
  }
}
export function chatErrorMessage(error: unknown) {
  const code = error instanceof ChatError ? error.code : '';

  if (code === 'SESSION') {
    return 'Сессия изменилась или истекла. История и согласие скрыты; войдите и откройте чат заново.';
  }

  if (code === 'ACCESS') {
    return 'Доступ к чату этого отчёта не подтверждён. История скрыта; проверьте аккаунт и разрешение на отчёт.';
  }

  if (['STALE', 'LLM_STALE_REPORT', 'LLM_STALE_POLICY', 'LLM_HISTORY_CONFLICT'].includes(code)) {
    return 'Отчёт, политика или ревизия истории изменились. Обновите историю и подтвердите согласие заново.';
  }

  if (['TIMEOUT', 'ABORTED', 'LLM_REQUEST_ABORTED', 'LLM_PROVIDER_TIMEOUT'].includes(code)) {
    return 'Ожидание остановлено. Передача уже могла начаться, а ответ — сохраниться. Сначала обновите историю; автоматического повтора и возврата квоты нет.';
  }

  if (['LLM_QUOTA_EXCEEDED', 'LLM_BUDGET_EXCEEDED', 'LLM_CAPACITY'].includes(code)) {
    return 'Достигнут лимит запросов или квоты. Исходные findings и coverage остаются в отчёте.';
  }

  if (['LLM_CONTEXT_LIMIT', 'LLM_HISTORY_CAPACITY'].includes(code)) {
    return 'Обязательный контекст или история не помещаются. Подтверждённые решения не удалены; запрос не повторяется автоматически.';
  }

  if (code === 'LLM_CONFIGURATION_UNAVAILABLE') {
    return 'Серверный ключ или политика провайдера не настроены либо чат выключен. Точная причина не раскрывается; не вводите API-ключ в вопрос. Исходный отчёт сохранён.';
  }

  const providerDetails = error instanceof ChatError ? providerFailureDetails(error.providerFailure) : '';

  if (code === 'LLM_PROVIDER_RATE_LIMITED') {
    return (
      'Провайдер занят или ограничил частоту запросов.' +
      providerDetails +
      ' Автоматического повтора нет; возврат квоты не гарантирован. Сначала обновите историю; повтор — только вручную после нового согласия. Исходный отчёт сохранён.'
    );
  }

  if (code === 'LLM_PROVIDER_AUTH_FAILED') {
    return (
      'Провайдер отклонил серверный ключ. Обратитесь к оператору; не вводите ключ в интерфейс.' +
      providerDetails +
      ' Автоматического повтора нет; возврат квоты не гарантирован. Сначала обновите историю; новый запрос требует нового согласия. Исходный отчёт сохранён.'
    );
  }

  if (['LLM_PROVIDER_UNAVAILABLE', 'LLM_UNAVAILABLE'].includes(code)) {
    return (
      'Провайдер недоступен или не вернул проверенный полный ответ.' +
      providerDetails +
      ' Сначала обновите историю: запрос уже мог быть учтён. Автоматического повтора нет; исходный отчёт сохранён.'
    );
  }

  if (code === 'LLM_HISTORY_UNAVAILABLE') {
    return 'Хранилище истории недоступно. Доступность провайдера не подтверждена; исходный отчёт сохранён.';
  }

  if (['LLM_REPORT_UNAVAILABLE', 'REPORT_UNAVAILABLE'].includes(code)) {
    return 'Контекст этого отчёта недоступен или не поддерживается чатом. Это не означает отсутствие находок; исходный отчёт остаётся отдельно.';
  }

  if (code === 'LLM_NO_EVIDENCE') {
    return 'Нет подтверждённых источников для ответа. Непроверенное покрытие не означает ноль проблем; запрос не повторяется автоматически.';
  }

  if (code === 'DUPLICATE') {
    return 'Запрос уже зарегистрирован. Ответ не переотправлен; обновите историю вручную. Новая генерация и возврат квоты не заявлены.';
  }

  if (code === 'INPUT') {
    return 'Введите вопрос без секретов. Например, до 1 024 русских букв или 2 048 английских.';
  }

  return 'Не удалось безопасно прочитать ответ. Обновите историю перед новым запросом; исходный отчёт сохранён.';
}
