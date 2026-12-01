import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { useSummaryUpdateSummaryApiV1MeetingMeetingIdSummary } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import type { MeetingSummaryPayload } from '../types/meeting-summary.types';

export const useUpdateMeetingSummary = () => {
  const mutation = useSummaryUpdateSummaryApiV1MeetingMeetingIdSummary(kubbAuthHookClientOptions);

  const updateSummary = (meetingId: string, body: MeetingSummaryPayload): void => {
    mutation.mutate({
      meeting_id: meetingId,
      data: body,
    });
  };

  const updateSummaryAsync = async (meetingId: string, body: MeetingSummaryPayload) => {
    const response = await mutation.mutateAsync({
      meeting_id: meetingId,
      data: body,
    });

    return response.data;
  };

  const errorMessage = mutation.isError ? formatApiErrorMessage(getParsedErrorDetail(mutation.error)) : undefined;

  return {
    updateSummary,
    updateSummaryAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data,
  };
};
