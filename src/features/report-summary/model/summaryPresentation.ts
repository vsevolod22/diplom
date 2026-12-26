import type { ReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { isPaidDisclosure } from '@/shared/api/scans/llmPublicContract';
import {
  SummaryError,
  summaryErrorMessage,
  type SummaryContext,
  type SummaryFailureDiagnostic,
} from '@/shared/api/scans/llmSummaryClient';
import { UsageError } from '@/shared/api/scans/llmUsageClient';
import {
  allowAutomationDisclosure,
  allowSummaryAutomation,
  ReportAutomationError,
} from '@/shared/api/scans/reportAutomation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import type { SummaryOperation, SummaryResult } from './summaryRequest';

export type SummaryMessage = SummaryError | string;
export type SummaryPostFailure = { diagnostic?: SummaryFailureDiagnostic };

export function summaryFailure(error: unknown, operation: SummaryOperation): SummaryMessage {
  if (operation === 'generation' && error instanceof ReportAutomationError) {
    return error.code === 'DISCLOSURE'
      ? summaryErrorMessage(new SummaryError('LLM_STALE_POLICY'))
      : 'Не удалось подготовить разбор.';
  }

  if (error instanceof SummaryError) {
    return operation === 'lookup' && error.code === 'TIMEOUT'
      ? 'Проверка условий не завершилась. Запрос провайдеру не отправлен.'
      : error;
  }

  if (error instanceof UsageError) {
    return new SummaryError('LLM_QUOTA_UNAVAILABLE');
  }

  return summaryErrorMessage(error);
}

export function consentRenewalMessage(context: SummaryContext) {
  return isPaidDisclosure(context.disclosure)
    ? `Для ${context.disclosure.provider} требуется новое согласие.`
    : summaryErrorMessage(new SummaryError('LLM_STALE_POLICY'));
}

export function usageUnknown(message: SummaryMessage) {
  return message instanceof SummaryError && message.code === 'LLM_QUOTA_UNAVAILABLE';
}

function requiresLookup(message: SummaryMessage) {
  return (
    message instanceof SummaryError &&
    (usageUnknown(message) ||
      ['STALE', 'LLM_STALE_POLICY', 'LLM_STALE_REPORT', 'LLM_CONFIGURATION_UNAVAILABLE', 'SESSION'].includes(
        message.code,
      ))
  );
}

function cancellationMessage(message: SummaryMessage) {
  if (message instanceof SummaryError && message.code === 'LOOKUP_CANCELLED') {
    return 'Поиск остановлен. Проверка не отправила запрос провайдеру.';
  }

  if (message instanceof SummaryError && message.code === 'WAIT_CANCELLED') {
    return 'Ожидание остановлено. Запрос уже мог быть отправлен.';
  }

  return '';
}

function unavailableMessage(status: ScanStatus, context: SummaryContext | null, unsupported: boolean) {
  if (unsupported) {
    return summaryErrorMessage(new SummaryError('LLM_SUMMARY_UNSUPPORTED_REPORT'));
  }

  if (status.state !== 'completed') {
    return 'Для ИИ-разбора нужна полностью завершённая проверка.';
  }

  return context && !context.enabled ? 'ИИ-разбор сейчас недоступен.' : '';
}

type Options = {
  status: ScanStatus;
  context: SummaryContext | null;
  preferences: ReportPreferences;
  preferencesFailed: boolean;
  optInAvailable: boolean;
  optInFailed: boolean;
  unsupportedReport: boolean;
  message: SummaryMessage;
  operation: SummaryOperation | null;
  result: SummaryResult | null;
  missingResult: boolean;
  canCheckSaved: boolean;
  quotaBlocked: boolean;
};

export function summaryPresentation({
  status,
  context,
  preferences,
  preferencesFailed,
  optInAvailable,
  optInFailed,
  unsupportedReport,
  message,
  operation,
  result,
  missingResult,
  canCheckSaved,
  quotaBlocked,
}: Options) {
  const authorized = !!context && allowSummaryAutomation(preferences, context);
  const disclosure = context?.disclosure;
  const paidDisclosure = isPaidDisclosure(disclosure) ? disclosure : null;
  const freeDisclosure =
    disclosure?.provider === 'OpenRouter' && allowAutomationDisclosure(disclosure, 'summary')
      ? disclosure
      : null;
  const supported = status.state === 'completed' && !unsupportedReport;
  const showConsent =
    !authorized && !result && supported && !!context?.enabled && !!(paidDisclosure || freeDisclosure);
  const retry: SummaryOperation | null =
    supported && !showConsent ? (authorized && !requiresLookup(message) ? 'generation' : 'lookup') : null;
  const capacityFailure =
    message instanceof SummaryError && message.code === 'LLM_HISTORY_CAPACITY' ? message : null;
  const cancellation = cancellationMessage(message);
  const failureMessage = typeof message === 'string' ? message : summaryErrorMessage(message);
  const unavailable = unavailableMessage(status, context, unsupportedReport);
  const errorMessage = optInFailed ? 'Не удалось сохранить настройку авторазбора.' : failureMessage;
  const notice = cancellation || unavailable;
  const failure = notice || errorMessage;
  const pending = operation !== null;
  const idle = !pending && !result;

  return {
    state: pending ? 'loading' : result ? 'result' : failure ? 'error' : 'empty',
    pending,
    lookup: operation === 'lookup',
    result,
    missingResult,
    canCheckSaved,
    quotaBlocked,
    optInAvailable,
    showPreferencesRetry: preferencesFailed && !result,
    showDisabledHint: optInAvailable && idle && !preferences.autoSummary,
    showEmpty: (missingResult || authorized) && idle && !failure,
    showFailure: !!failure && idle && (!capacityFailure || canCheckSaved || !!unavailable),
    authorized,
    enabled: !!context?.enabled,
    paidDisclosure,
    freeDisclosure,
    showConsent,
    retry,
    savedCheckOnly: !!capacityFailure || (showConsent && !!cancellation && canCheckSaved),
    capacityFailure,
    notice,
    alert: notice ? null : errorMessage,
  };
}

export type SummaryPresentation = ReturnType<typeof summaryPresentation>;
