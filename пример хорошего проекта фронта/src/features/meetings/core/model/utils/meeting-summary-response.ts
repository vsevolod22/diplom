import type { ResponseConfig } from '@/shared/api/request-client';
import { isRecord } from '@/shared/utils';

import type { MeetingSummaryResponse } from '../types/meeting-summary.types';

export type MeetingSummaryQueryData = ResponseConfig<unknown>;

const normalizeStatusValue = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return normalized || null;
};

export const isMeetingSummaryQueryData = (value: unknown): value is MeetingSummaryQueryData =>
  isRecord(value) &&
  'data' in value &&
  typeof value.status === 'number' &&
  'statusText' in value &&
  'headers' in value;

const isSummaryPayload = (value: unknown): value is MeetingSummaryResponse => {
  if (!isRecord(value)) {
    return false;
  }

  const hasSummaryPayloadFields =
    'summary' in value ||
    'contain' in value ||
    'transcribe' in value ||
    'to_do' in value ||
    'progress_stage' in value ||
    'progress_stages' in value ||
    'summary_status' in value ||
    'is_finish' in value ||
    'overall_progress' in value ||
    'transcribe_status' in value ||
    'transcription_status' in value ||
    'transcribeStatus' in value ||
    'transcriptionStatus' in value;

  if (hasSummaryPayloadFields) {
    return true;
  }

  return typeof value.status === 'string' || value.status === null;
};

const unwrapSummaryPayload = (value: unknown): MeetingSummaryResponse | null => {
  if (isMeetingSummaryQueryData(value)) {
    return unwrapSummaryPayload(value.data);
  }

  if (isSummaryPayload(value)) {
    return value;
  }

  if (!isRecord(value)) {
    return null;
  }

  if ('data' in value && isSummaryPayload(value.data)) {
    return value.data;
  }

  if ('detail' in value && isSummaryPayload(value.detail)) {
    return value.detail;
  }

  return null;
};

export const buildMeetingSummaryQueryData = (
  data: unknown,
  status: number,
  statusText = '',
): MeetingSummaryQueryData => ({
  data,
  status,
  statusText,
  headers: new Headers(),
});

const attachHttpStatus = (payload: MeetingSummaryResponse, status: number): MeetingSummaryResponse => ({
  ...payload,
  http_status: status,
});

const resolveTranscriptionStatus = (summary?: MeetingSummaryResponse | null): string | null => {
  if (!summary) {
    return null;
  }

  const rawStatus =
    summary.status ??
    summary.transcribe_status ??
    summary.transcription_status ??
    (summary as Record<string, unknown>).status ??
    (summary as Record<string, unknown>).transcribeStatus ??
    (summary as Record<string, unknown>).transcriptionStatus;

  return normalizeStatusValue(rawStatus);
};

export const isNoAudioSummaryResponse = (summary?: MeetingSummaryResponse | null): boolean => {
  if (!summary) {
    return false;
  }

  const httpStatus = typeof summary.http_status === 'number' ? summary.http_status : null;
  if (httpStatus !== 200) {
    return false;
  }

  if (normalizeStatusValue(summary.summary_status) !== 'failed') {
    return false;
  }

  const hasKnownTranscriptionStatusField =
    'status' in summary ||
    'transcribe_status' in summary ||
    'transcription_status' in summary ||
    'transcribeStatus' in summary ||
    'transcriptionStatus' in summary;

  if (!hasKnownTranscriptionStatusField) {
    return false;
  }

  return resolveTranscriptionStatus(summary) === null;
};

const normalizeNoAudioSummary = (summary?: MeetingSummaryResponse | null): MeetingSummaryResponse | null => {
  if (!summary || !isNoAudioSummaryResponse(summary)) {
    return summary ?? null;
  }

  return {
    ...summary,
    contain: '',
    summary: '',
    to_do: Array.isArray(summary.to_do) ? summary.to_do : [],
    transcribe: [],
    is_finish: true,
    progress_stage: summary.progress_stage ?? 'done',
    overall_progress: 100,
  };
};

export const selectMeetingSummaryResponse = (
  input?: MeetingSummaryQueryData | MeetingSummaryResponse | null,
): MeetingSummaryResponse | null => {
  if (!input) {
    return null;
  }

  if (isMeetingSummaryQueryData(input)) {
    const payload = unwrapSummaryPayload(input.data);
    return payload ? normalizeNoAudioSummary(attachHttpStatus(payload, input.status)) : null;
  }

  if (isSummaryPayload(input)) {
    const status = typeof input.http_status === 'number' ? input.http_status : 200;
    return normalizeNoAudioSummary(attachHttpStatus(input, status));
  }

  return null;
};

export const createMeetingSummaryCacheData = (summary: MeetingSummaryResponse): MeetingSummaryQueryData =>
  buildMeetingSummaryQueryData(summary, typeof summary.http_status === 'number' ? summary.http_status : 200);
