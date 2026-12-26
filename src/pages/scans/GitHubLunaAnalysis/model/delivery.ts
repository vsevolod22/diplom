import { githubGenerationFailureReason } from '@/shared/api/scans/githubGenerationFailure';
import {
  canRetryGitHubRead,
  GitHubScanHttpError,
  type GitHubLunaContext,
} from '@/shared/api/scans/githubScanTransport';
import { countLabel } from './reportText';
import type { SendFailure } from './types';

const admissionMessages = {
  unavailable: 'Объяснение недоступно.',
  insufficient: 'Недостаточно бюджета.',
  policy_fault: 'Не удалось рассчитать стоимость.',
  'already-sent': 'Запрос принят',
};

export function requestError(error: unknown, fallback: string) {
  if (!(error instanceof GitHubScanHttpError)) {
    return fallback;
  }

  switch (error.status) {
    case 401:
      return 'Сессия истекла. Войдите снова.';
    case 403:
      return 'Запрос по отчёту отклонён.';
    case 404:
      return 'Объяснение отчёта недоступно.';
    case 409:
      return 'Отчёт, условия или статус запроса изменились.';
    case 429:
      return 'Достигнут лимит запросов или бюджета.';
    default:
      return fallback;
  }
}

function explanationFailure(error: unknown) {
  const failure = error instanceof GitHubScanHttpError ? error.generationFailure : undefined;

  if (failure?.stage === 'before-dispatch') {
    return 'Запрос не отправлен.';
  }

  return failure
    ? githubGenerationFailureReason(failure)
    : requestError(error, 'Статус запроса Luna неизвестен.');
}

export function classifyFailure(error: unknown) {
  const stage = error instanceof GitHubScanHttpError ? error.generationFailure?.stage : undefined;
  const uncertain =
    stage === 'publication' ||
    ((!stage || stage === 'unknown') &&
      (canRetryGitHubRead(error) || (error instanceof GitHubScanHttpError && error.status === 409)));

  return {
    uncertain,
    failure: (): SendFailure => ({
      message: explanationFailure(error),
      unknown: uncertain || stage === 'provider-http',
      allowRetryAfterStatus: stage === 'before-dispatch' && canRetryGitHubRead(error),
    }),
  };
}

export function deliveryState(
  context: GitHubLunaContext | null,
  submitted: boolean,
  sendError: SendFailure | null | undefined,
  statusFeedback: string | null,
) {
  const explanation = context?.explanation ?? null;

  const canOffer = context?.admission === 'fits' && !!context.policyVersion && !explanation && !submitted;
  const selection = context?.selection;
  const coverage =
    selection && selection.omittedFindings > 0
      ? `В разбор войдут ${selection.selectedFindings} из ${countLabel(selection.totalFindings, 'находки', 'находок', 'находок')}.`
      : null;

  const registered = context?.admission === 'already-sent';
  const notice =
    context && context.admission !== 'fits'
      ? admissionMessages[context.admission]
      : submitted && (!sendError || statusFeedback || sendError.unknown)
        ? 'Статус запроса неизвестен'
        : context && !context.policyVersion
          ? 'Условия запроса не подтверждены.'
          : null;

  return {
    explanation,
    canOffer,
    coverage,
    registered,
    notice,
    errorMessage: submitted && notice ? null : (statusFeedback ?? sendError?.message),
  };
}
