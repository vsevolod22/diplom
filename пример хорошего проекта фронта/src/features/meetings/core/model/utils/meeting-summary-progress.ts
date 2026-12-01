import type { MeetingSummaryProgressStage, MeetingSummaryResponse } from '../types/meeting-summary.types';

import { isNoAudioSummaryResponse } from './meeting-summary-response';

const clampProgress = (value: number): number => Math.min(100, Math.max(0, value));

const normalizeStatusValue = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return normalized || null;
};

const normalizeProgressValue = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return clampProgress(value);
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return clampProgress(parsed);
    }
  }

  return null;
};

export const resolveMeetingSummaryProgressState = (
  summary?: MeetingSummaryResponse | null,
): {
  stage: string | null;
  progress: number | null;
  stages: MeetingSummaryProgressStage[];
} => {
  const stages = Array.isArray(summary?.progress_stages) ? summary.progress_stages : [];
  const currentStage = stages.find((stage) => stage?.state === 'current')?.stage ?? null;
  const stage = summary?.progress_stage ?? currentStage ?? null;
  const stageEntry =
    (stage ? stages.find((item) => item?.stage === stage) : undefined) ??
    stages.find((item) => item?.state === 'current');
  const progress = normalizeProgressValue(stageEntry?.progress) ?? normalizeProgressValue(summary?.overall_progress);

  return { stage, progress, stages };
};

export const isMeetingSummaryFinal = (summary?: MeetingSummaryResponse | null): boolean => {
  if (!summary) {
    return false;
  }

  if (isNoAudioSummaryResponse(summary)) {
    return true;
  }

  if (summary.is_finish !== true) {
    return false;
  }

  const status = normalizeStatusValue(summary.summary_status);
  if (status === 'done' || status === 'partial') {
    return true;
  }

  return normalizeStatusValue(summary.progress_stage) === 'done';
};
