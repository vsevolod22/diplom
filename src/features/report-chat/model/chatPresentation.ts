import { ChatError } from '@/shared/api/scans/llmChatClient';
import { validChatText, type ChatContext, type ChatHistory, type ChatReadiness } from '@/shared/api/scans/llmChatContract';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import type { LlmUsage } from '@/shared/api/scans/llmUsageClient';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import { scanChatInputFeedback } from './scanChatInputFeedback';

export type ChatOperation = 'read' | 'chat' | 'decision';
export type ChatRequestPhase = 'checking' | 'answering' | 'verifying';
export type ChatSnapshot = {
  context: ChatContext;
  history: ChatHistory;
  usage: LlmUsage | null;
  sources: SummarySource[];
};
export const readinessMessages = {
  'configuration-required': 'Чат не настроен. Обратитесь к оператору.',
  'environment-key-required': 'Требуется серверная настройка провайдера. Не вводите ключ в интерфейс.',
  'accounting-configuration-required': 'Ассистент временно недоступен. Обратитесь к оператору.',
  'public-key-required': 'Чат не настроен. Обратитесь к оператору; не вводите ключи в чат.',
  'public-key-unsafe': 'Настройки чата не прошли проверку безопасности. Обратитесь к оператору.',
  'quota-store-unavailable': 'Не удалось проверить лимиты. Попробуйте обновить историю позже.',
  'history-store-unavailable': 'История временно недоступна. Попробуйте позже.',
  'provider-profile-unavailable': 'Сервис ответов недоступен. Обратитесь к оператору.',
};
export function chatErrorMessage(error: unknown, operation: ChatOperation = 'chat') {
  const code = error instanceof ChatError ? error.code : '';
  if (code === 'SESSION') return 'Сессия изменилась или истекла. Войдите заново.';
  if (code === 'ACCESS') return 'Доступ к чату этого отчёта не подтверждён. Проверьте аккаунт.';
  if (['STALE', 'LLM_STALE_REPORT', 'LLM_STALE_POLICY', 'LLM_HISTORY_CONFLICT'].includes(code))
    return 'Данные отчёта или условия чата изменились. Обновите историю перед отправкой.';
  if (operation === 'read') {
    if (['TIMEOUT', 'ABORTED', 'LLM_REQUEST_ABORTED'].includes(code))
      return 'Обновление истории остановлено. Это было только чтение: новый вопрос не отправлялся. Данные скрыты до успешной проверки; обновите историю вручную.';
    return 'Не удалось проверить сохранённую историю. Данные скрыты до успешной проверки; обновите историю вручную. Новый вопрос не отправлялся.';
  }
  if (['TIMEOUT', 'ABORTED', 'LLM_REQUEST_ABORTED', 'LLM_PROVIDER_TIMEOUT'].includes(code))
    return 'Ожидание остановлено. Ответ ещё может сохраниться — обновите историю перед повтором.';
  if (['LLM_QUOTA_EXCEEDED', 'LLM_BUDGET_EXCEEDED', 'LLM_CAPACITY'].includes(code))
    return 'Достигнут лимит запросов. Попробуйте позже.';
  if (code === 'LLM_HISTORY_CAPACITY')
    return 'Недостаточно доступной ёмкости хранилища истории. Это может быть общий лимит сервиса, а не размер этого чата. Обратитесь к оператору; автоматического повтора нет.';
  if (code === 'LLM_CONTEXT_LIMIT')
    return 'Обязательный контекст не помещается в новый запрос. История не удаляется; автоматического повтора нет.';
  if (code === 'LLM_CONFIGURATION_UNAVAILABLE') return 'Чат не настроен. Обратитесь к оператору.';
  if (code === 'LLM_PROVIDER_RATE_LIMITED') return 'Сервис ответов занят. Обновите историю перед повтором.';
  if (code === 'LLM_PROVIDER_AUTH_FAILED') return 'Чат временно недоступен. Обратитесь к оператору.';
  if (['LLM_PROVIDER_UNAVAILABLE', 'LLM_UNAVAILABLE'].includes(code))
    return 'Сервис ответов недоступен. Обновите историю перед повтором.';
  if (code === 'LLM_HISTORY_UNAVAILABLE') return 'История временно недоступна. Попробуйте позже.';
  if (['LLM_REPORT_UNAVAILABLE', 'REPORT_UNAVAILABLE'].includes(code))
    return 'Отчёт недоступен для чата. Проверьте доступ к отчёту.';
  if (code === 'LLM_NO_EVIDENCE') return 'Нет подтверждённых источников для ответа.';
  if (code === 'DUPLICATE') return 'Запрос уже зарегистрирован. Обновите историю, чтобы увидеть ответ.';
  if (code === 'INPUT') return 'Введите короткий вопрос без ссылок и секретов.';
  return 'Не удалось проверить ответ. Обновите историю перед повтором.';
}
export const checkLabels = { secret: 'Секреты', vuln: 'Уязвимости', config: 'Конфигурация' };
export const severityLabels: Record<string, string> = {
  CRITICAL: 'Критическая',
  HIGH: 'Высокая',
  MEDIUM: 'Средняя',
  LOW: 'Низкая',
  INFO: 'Информационная',
  UNKNOWN: 'Неизвестна',
};
export function coverageLabel(outcome?: string) {
  const labels: Record<string, string> = {
    checked: 'проверено',
    unsupported: 'не поддерживается',
    failed: 'ошибка проверки',
    skipped: 'пропущено',
    cancelled: 'отменено',
    not_checked: 'не проверено',
    unknown: 'неизвестно',
    not_authorized: 'не разрешено',
  };
  return outcome ? (labels[outcome] ?? 'неизвестно') : 'неизвестно';
}
export function coverageReason(reason: string) {
  const labels: Record<string, string> = {
    SCAN_FAILED: 'ошибка сканирования',
    SCAN_TIMEOUT: 'истекло время сканирования',
    DB_UNAVAILABLE: 'база уязвимостей недоступна',
    OS_EOL: 'поддержка ОС завершена',
    OS_UNKNOWN: 'ОС не определена',
    NODE_INVENTORY_ABSENT: 'состав пакетов Node.js отсутствует',
    NODE_INVENTORY_UNKNOWN: 'состав пакетов Node.js не установлен',
  };
  return labels[reason] ?? 'причина не установлена';
}
export function sourceLabel(label: string) {
  return label
    .split(' · ')
    .map(
      (part) =>
        severityLabels[part] ??
        (part === 'Secrets'
          ? 'Секреты'
          : part === 'Debian advisory (не CVE)'
            ? 'Уведомление Debian (не CVE)'
            : part === 'Debian DLA advisory (не CVE)'
              ? 'Бюллетень Debian DLA (не CVE)'
              : part),
    )
    .join(' · ');
}

type ChatDisclosure = NonNullable<ChatContext['disclosure']>;

export function formatChatProviderCost(provider: ChatDisclosure['provider']) {
  if (provider === 'OpenRouter') return 'Тариф провайдера — $0.';
  if (provider === 'ModuleAPI') return 'Запрос платный; тариф провайдера не подтверждён.';
  return 'Запрос платный; расчёт расходов — оценка, не счёт.';
}

export function formatChatProviderRetention(retention: ChatDisclosure['retention']) {
  if (retention === 'unknown') return 'Условия хранения и обучения неизвестны.';
  if (retention === 'no-storage') return 'Отсутствие хранения и обучения заявлено, но не подтверждено.';
  return 'Запрет обучения заявлен, но хранение возможно.';
}

// Display projections only. Live authority and mutation guards stay in the controller.
export function chatPresentation({ snapshot, question, decision, pending, operation, publicReport, readiness, message }: {
  snapshot: ChatSnapshot | null;
  question: string;
  decision: string;
  pending: boolean;
  operation: ChatOperation;
  publicReport: boolean;
  readiness: ChatReadiness | null;
  message: string;
}) {
  const context = snapshot?.context;
  const questionFeedback = scanChatInputFeedback(question);
  const decisionFeedback = scanChatInputFeedback(decision);
  const questionInvalid = question.length > 0 && !validChatText(question);
  const decisionInvalid = decision.length > 0 && !validChatText(decision);
  const needsReadiness = publicReport || isPaidDisclosure(context?.disclosure);
  const generationAllowed = !!context?.enabled && (!needsReadiness || readiness?.localReady === true);
  const connection = pending
    ? operation === 'read'
      ? 'Читаем сохранённую историю… Новый вопрос не отправляется.'
      : operation === 'chat'
        ? ''
        : 'Сохраняем решение…'
    : snapshot
      ? context?.pending
        ? ''
        : needsReadiness && !readiness?.localReady
          ? readiness?.blockers.length
            ? readinessMessages[readiness.blockers[0]]
            : 'Не удалось проверить готовность чата. Обновите историю позже.'
          : context?.enabled
            ? ''
            : 'Новые ответы отключены. История доступна.'
      : message ? '' : 'Не удалось подключить чат. Обновите историю.';
  const paid = isPaidDisclosure(context?.disclosure);
  const sendLabel = paid ? 'Отправить вопрос' : context?.disclosure?.provider === 'OpenRouter' ? 'Отправить вопрос' : 'Отправка недоступна';
  return { context, questionFeedback, decisionFeedback, questionInvalid, decisionInvalid,
    needsReadiness, generationAllowed, connection, paid, sendLabel };
}
