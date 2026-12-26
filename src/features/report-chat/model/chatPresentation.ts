import type { ReportPreferencesSyncStatus } from '@/shared/api/preferences/reportPreferences';
import { ChatError } from '@/shared/api/scans/llmChatClient';
import {
  validChatQuestion,
  validChatText,
  type ChatContext,
  type ChatReadiness,
} from '@/shared/api/scans/llmChatContract';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import type { ChatSnapshot } from './chatSnapshot';
import { scanChatInputFeedback } from './scanChatInputFeedback';

export type { ChatSnapshot } from './chatSnapshot';
export type ChatOperation = 'read' | 'chat' | 'decision';
export type ChatRequestPhase = 'checking' | 'answering' | 'verifying';
export const readinessMessages = {
  'configuration-required': 'Чат не настроен. Обратитесь к оператору.',
  'environment-key-required': 'Требуется серверная настройка провайдера. Не вводите ключ в интерфейс.',
  'accounting-configuration-required': 'Ассистент временно недоступен. Обратитесь к оператору.',
  'public-key-required': 'Чат не настроен. Обратитесь к оператору; не вводите ключи в чат.',
  'public-key-unsafe': 'Настройки чата не прошли проверку безопасности. Обратитесь к оператору.',
  'quota-store-unavailable': 'Учёт лимитов временно недоступен.',
  'history-store-unavailable': 'История временно недоступна. Попробуйте позже.',
  'provider-profile-unavailable': 'Сервис ответов недоступен. Обратитесь к оператору.',
};
export const CHAT_UNAVAILABLE_MESSAGE = 'Чат временно недоступен.';
export const CHAT_NO_FUNDS_MESSAGE = 'Недостаточно средств для ответа. Проверьте лимиты ИИ в профиле.';
export function chatErrorMessage(error: unknown, operation: ChatOperation = 'chat') {
  const code = error instanceof ChatError ? error.code : '';
  const failure = error instanceof ChatError ? error.generationFailure : undefined;

  if (code === 'SESSION') {
    return 'Сессия истекла. Войдите заново.';
  }

  if (code === 'ACCESS') {
    return 'Нет доступа к чату этого отчёта.';
  }

  if (['STALE', 'LLM_STALE_REPORT', 'LLM_STALE_POLICY', 'LLM_HISTORY_CONFLICT'].includes(code)) {
    return 'Данные отчёта изменились. Обновите чат.';
  }

  if (code === 'CHAT_AUTHORIZATION_CHANGED') {
    return 'Нужно подтвердить согласие заново.';
  }

  if (code === 'CONSENT_CHANGED') {
    return 'Согласие изменилось. Вопрос не отправлен.';
  }

  if (code === 'CONSENT_UNCERTAIN') {
    return 'Не удалось подтвердить согласие. Вопрос не отправлен.';
  }

  if (code === 'CONSENT_SAVE_FAILED') {
    return 'Не удалось сохранить согласие. Вопрос не отправлен.';
  }

  if (code === 'CONSENT_CHECK_FAILED') {
    return 'Не удалось проверить согласие. Вопрос не отправлен.';
  }

  if (['LLM_QUOTA_EXCEEDED', 'LLM_BUDGET_EXCEEDED'].includes(code)) {
    return CHAT_NO_FUNDS_MESSAGE;
  }

  if (operation === 'read') {
    if (['TIMEOUT', 'ABORTED', 'LLM_REQUEST_ABORTED'].includes(code)) {
      return 'Загрузка остановлена.';
    }

    if (['LLM_REPORT_UNAVAILABLE', 'REPORT_UNAVAILABLE'].includes(code)) {
      return CHAT_UNAVAILABLE_MESSAGE;
    }

    if (code === 'LLM_HISTORY_UNAVAILABLE') {
      return 'История чата временно недоступна.';
    }

    return 'Не удалось загрузить чат.';
  }

  if (['TIMEOUT', 'ABORTED', 'DELIVERY', 'LLM_REQUEST_ABORTED', 'LLM_PROVIDER_TIMEOUT'].includes(code)) {
    return 'Не удалось получить ответ. Обновите историю.';
  }

  if (failure?.stage === 'invalid-response' || code === 'LLM_INVALID_RESPONSE' || code === 'INVALID') {
    return 'ИИ не смог дать проверенный ответ.';
  }

  if (code === 'LLM_CAPACITY' || code === 'LLM_PROVIDER_RATE_LIMITED') {
    return 'Сервис занят. Попробуйте позже.';
  }

  if (code === 'LLM_HISTORY_CAPACITY') {
    return 'История заполнена. Обратитесь к оператору.';
  }

  if (code === 'LLM_CONTEXT_LIMIT') {
    return 'Вопрос не помещается в контекст.';
  }

  if (code === 'LLM_CONFIGURATION_UNAVAILABLE') {
    return 'Чат не настроен. Обратитесь к оператору.';
  }

  if (code === 'LLM_HISTORY_UNAVAILABLE') {
    return 'История чата временно недоступна.';
  }

  if (
    [
      'LLM_PROVIDER_UNAVAILABLE',
      'LLM_UNAVAILABLE',
      'LLM_PROVIDER_AUTH_FAILED',
      'LLM_REPORT_UNAVAILABLE',
      'REPORT_UNAVAILABLE',
      'CHAT_SAVED_CONSENT_UNAVAILABLE',
    ].includes(code)
  ) {
    return CHAT_UNAVAILABLE_MESSAGE;
  }

  if (code === 'LLM_NO_EVIDENCE') {
    return 'Нет подтверждённых источников для ответа.';
  }

  if (code === 'DUPLICATE') {
    return 'Запрос уже отправлен.';
  }

  if (code === 'INPUT') {
    return 'Проверьте текст вопроса.';
  }

  if (failure?.stage === 'before-dispatch' && failure.usage === 'not-dispatched') {
    return CHAT_UNAVAILABLE_MESSAGE;
  }

  return 'Не удалось получить ответ.';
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
    SBOM_INVENTORY_UNKNOWN: 'состав пакетов не определён',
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
  if (provider === 'OpenRouter') {
    return 'Тариф провайдера — $0.';
  }

  if (provider === 'ModuleAPI') {
    return 'Запрос платный; тариф провайдера не подтверждён.';
  }

  return 'Запрос платный; расчёт расходов — оценка, не счёт.';
}

export function formatChatProviderRetention(retention: ChatDisclosure['retention']) {
  if (retention === 'unknown') {
    return 'Условия хранения и обучения неизвестны.';
  }

  if (retention === 'no-storage') {
    return 'Отсутствие хранения и обучения заявлено, но не подтверждено.';
  }

  return 'Запрет обучения заявлен, но хранение возможно.';
}

function readinessMessage(readiness: ChatReadiness | null) {
  return readiness?.blockers.length
    ? readinessMessages[readiness.blockers[0]]
    : 'Не удалось проверить готовность чата. Обновите историю позже.';
}

type PresentationInput = {
  snapshot: ChatSnapshot | null;
  question: string;
  visibleText?: string;
  decision: string;
  pending: boolean;
  operation: ChatOperation;
  publicReport: boolean;
  readiness: ChatReadiness | null;
  message: string;
};

// Display projections only. Live authority and mutation guards stay in the controller.
export function chatPresentation({
  snapshot,
  question,
  visibleText,
  decision,
  pending,
  operation,
  publicReport,
  readiness,
  message,
}: PresentationInput) {
  const context = snapshot?.context;
  const questionFeedback = scanChatInputFeedback(question, visibleText);
  const decisionFeedback = scanChatInputFeedback(decision);
  const questionInvalid = question.length > 0 && !validChatQuestion(question);
  const decisionInvalid = decision.length > 0 && !validChatText(decision);
  const paid = isPaidDisclosure(context?.disclosure);
  const needsReadiness = publicReport || paid;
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
          ? readinessMessage(readiness)
          : context?.enabled
            ? ''
            : 'Новые ответы отключены. История доступна.'
      : message
        ? ''
        : 'Не удалось подключить чат. Обновите историю.';
  const sendLabel =
    paid || context?.disclosure?.provider === 'OpenRouter' ? 'Отправить вопрос' : 'Отправка недоступна';

  return {
    context,
    questionFeedback,
    decisionFeedback,
    questionInvalid,
    decisionInvalid,
    needsReadiness,
    generationAllowed,
    connection,
    paid,
    sendLabel,
  };
}

type ScanPresentationInput = PresentationInput & {
  preferencesRefreshNeeded: boolean;
  preferencesSync: ReportPreferencesSyncStatus;
  legacyBlocked: boolean;
};

export function scanChatPresentation(input: ScanPresentationInput) {
  const presentation = chatPresentation(input);
  const { snapshot, pending, readiness, preferencesRefreshNeeded, preferencesSync, legacyBlocked } = input;
  const { context } = presentation;
  const needsReadiness = presentation.needsReadiness || context?.requiresSavedConsent === true;
  const generationAllowed =
    !!snapshot?.sources.length &&
    !legacyBlocked &&
    presentation.generationAllowed &&
    (!needsReadiness || readiness?.localReady === true);
  let connection = presentation.connection;

  if (preferencesRefreshNeeded && !pending) {
    connection = preferencesSync === 'error' ? 'Настройки отчёта недоступны.' : 'Проверяем настройки отчёта…';
  } else if (
    !connection &&
    !pending &&
    !context?.pending &&
    needsReadiness &&
    !readiness?.localReady &&
    context?.enabled
  ) {
    connection = readinessMessage(readiness);
  }

  return { ...presentation, needsReadiness, generationAllowed, connection };
}
