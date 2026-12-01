import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import { isRecord } from '@/shared/utils';

const toStatusCode = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
};

const statusFromDetailCode = (error: unknown): number | undefined => {
  if (!isRecord(error) || !isRecord(error.detail)) {
    return undefined;
  }

  return toStatusCode(error.detail.code) ?? toStatusCode(error.detail.status);
};

export const getMeetingSummaryStatusFromError = (error: unknown): number | undefined => {
  const parsed = parseApiError(error);
  return parsed.status ?? statusFromDetailCode(error) ?? (error instanceof Response ? error.status : undefined);
};

const getMeetingSummaryMessageFromError = (error: unknown): string => {
  const parsed = parseApiError(error);

  if (typeof parsed.detail === 'string') {
    return parsed.detail;
  }

  if (typeof parsed.message === 'string') {
    return parsed.message;
  }

  return '';
};

export const extractMeetingSummaryErrorPayload = (error: unknown): unknown => {
  if (!isRecord(error) || !isRecord(error.response)) {
    return error;
  }

  return 'data' in error.response ? error.response.data : error;
};

export const isMeetingSummaryTooEarlyError = (error: unknown): boolean => {
  if (getMeetingSummaryStatusFromError(error) === 425) {
    return true;
  }

  const message = getMeetingSummaryMessageFromError(error).toLowerCase();
  if (!message) {
    return false;
  }

  return (
    message.includes('too early') ||
    message.includes('not ready') ||
    message.includes('processing') ||
    message.includes('in progress') ||
    message.includes('cаммари еще готовится') ||
    message.includes('саммари ещё готовится') ||
    message.includes('еще готов') ||
    message.includes('ещё готов') ||
    message.includes('в обработке') ||
    message.includes('готовится')
  );
};

export const getCurrentMeetingSummaryError = (query: unknown): unknown => {
  if (!isRecord(query)) {
    return undefined;
  }

  const state = isRecord(query.state) ? query.state : undefined;

  return query.error ?? query.failureReason ?? query.fetchFailureReason ?? state?.error ?? state?.fetchFailureReason;
};

export const getMeetingSummaryErrorMessage = (error: unknown): string | undefined => {
  if (!error || isMeetingSummaryTooEarlyError(error)) {
    return undefined;
  }

  return formatApiErrorMessage(parseApiError(error).detail);
};
