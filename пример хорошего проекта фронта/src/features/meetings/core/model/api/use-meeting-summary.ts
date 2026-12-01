import { queryOptions, useQuery } from '@tanstack/react-query';
import { summaryGetSummaryApiV1MeetingMeetingIdSummaryQueryKey } from '@/shared/api/kubb';
import { kubbAuthRequestClient } from '@/shared/api/request-client';
import type { MeetingSummaryResponse } from '../types/meeting-summary.types';
import {
  buildMeetingSummaryQueryData,
  createMeetingSummaryCacheData,
  extractMeetingSummaryErrorPayload,
  getCurrentMeetingSummaryError,
  getMeetingSummaryErrorMessage,
  getMeetingSummaryStatusFromError,
  isMeetingSummaryFinal,
  isMeetingSummaryTooEarlyError,
  isNoAudioSummaryResponse,
  resolveMeetingSummaryProgressState,
  selectMeetingSummaryResponse,
  type MeetingSummaryQueryData,
} from '../utils/meeting-summary';

interface UseMeetingSummaryParams {
  meetingId?: string | null;
  enabled?: boolean;
}

export { createMeetingSummaryCacheData, selectMeetingSummaryResponse } from '../utils/meeting-summary';

export const meetingSummaryQueryOptions = (meetingId?: string | null) => {
  const normalizedMeetingId = meetingId ?? '';

  return queryOptions({
    enabled: Boolean(normalizedMeetingId),
    queryKey: summaryGetSummaryApiV1MeetingMeetingIdSummaryQueryKey({
      meeting_id: normalizedMeetingId,
    }),
    async queryFn({ signal }: { signal?: AbortSignal }) {
      const requestUrl = `/api/v1/meeting/${encodeURIComponent(normalizedMeetingId)}/summary/`;

      try {
        const response = await kubbAuthRequestClient<unknown>({
          method: 'GET',
          url: requestUrl,
          signal,
        });

        if (!response.data) {
          throw { status: response.status, detail: 'Empty response' };
        }

        return buildMeetingSummaryQueryData(response.data, response.status, response.statusText);
      } catch (error) {
        const status = getMeetingSummaryStatusFromError(error);

        if (status === 425) {
          const candidate = selectMeetingSummaryResponse(
            buildMeetingSummaryQueryData(extractMeetingSummaryErrorPayload(error), status),
          );

          if (candidate) {
            return buildMeetingSummaryQueryData(candidate, status);
          }
        }

        throw error;
      }
    },
    select: selectMeetingSummaryResponse,
  });
};

export const useMeetingSummary = ({ meetingId, enabled = true }: UseMeetingSummaryParams) => {
  const baseOptions = meetingSummaryQueryOptions(meetingId);

  const query = useQuery({
    ...baseOptions,
    enabled: Boolean(meetingId) && enabled,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: (queryState) => {
      const error = queryState.state.error ?? queryState.state.fetchFailureReason;
      const summary = selectMeetingSummaryResponse(
        queryState.state.data as MeetingSummaryQueryData | MeetingSummaryResponse | null | undefined,
      );
      const status = typeof summary?.http_status === 'number' ? summary.http_status : null;

      if (status === 425 || (summary && !isMeetingSummaryFinal(summary))) {
        return 1000;
      }

      return error && isMeetingSummaryTooEarlyError(error) ? 1000 : false;
    },
    retry: (_failureCount, error) => isMeetingSummaryTooEarlyError(error),
    retryDelay: () => 1000,
  });

  const currentError = getCurrentMeetingSummaryError(query);
  const summary = query.data ?? null;
  const httpStatus = typeof summary?.http_status === 'number' ? summary.http_status : null;
  const isTooEarly = (Boolean(currentError) && isMeetingSummaryTooEarlyError(currentError)) || httpStatus === 425;
  const isProcessing = Boolean(summary) ? httpStatus === 425 || !isMeetingSummaryFinal(summary) : isTooEarly;
  const progressState = resolveMeetingSummaryProgressState(summary);

  return {
    summary,
    isLoading: query.isLoading || isProcessing,
    isFetching: query.isFetching,
    isSuccess: query.isSuccess,
    isError: Boolean(currentError) && !isTooEarly,
    isTooEarly,
    isNoAudio: isNoAudioSummaryResponse(summary),
    isProcessing,
    isFinished: Boolean(summary) && httpStatus !== 425 && isMeetingSummaryFinal(summary),
    progressStage: progressState.stage,
    progressPercent: progressState.progress,
    progressStages: progressState.stages,
    refetch: query.refetch,
    errorMessage: getMeetingSummaryErrorMessage(currentError),
  };
};
