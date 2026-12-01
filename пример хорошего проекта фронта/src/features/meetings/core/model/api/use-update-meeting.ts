import { useQueryClient } from '@tanstack/react-query';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { useMeetingsUpdateMeetingApiV1MeetingMeetingId } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import type { MeetingUpdateDTO } from '@/shared/api/kubb/types';
import { LAST_OPENED_PROJECT_ID_STORAGE_KEY } from '@/shared/constants/storage';
import { isMeetingDetailQueryKey, isMeetingListQueryKey, isProjectMeetingsQueryKey } from './meeting-query-keys';

type MeetingUpdatePayload = MeetingUpdateDTO;

const getStoredProjectId = (): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  const value = localStorage.getItem(LAST_OPENED_PROJECT_ID_STORAGE_KEY);
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
};

export const useUpdateMeeting = () => {
  const queryClient = useQueryClient();

  const invalidateQueries = async (meetingId: string) => {
    const lastOpenedProjectId = getStoredProjectId();

    const tasks: Array<Promise<void>> = [
      queryClient.invalidateQueries({
        predicate: (query) => {
          return isMeetingListQueryKey(query.queryKey) || isMeetingDetailQueryKey(query.queryKey, meetingId);
        },
      }),
      queryClient.invalidateQueries({
        predicate: (query) => isProjectMeetingsQueryKey(query.queryKey, lastOpenedProjectId ?? undefined),
      }),
    ];

    await Promise.all(tasks);
  };

  const mutation = useMeetingsUpdateMeetingApiV1MeetingMeetingId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess: async (_data, variables) => invalidateQueries(variables.meeting_id),
    },
  });

  const updateMeeting = (meetingId: string, body: MeetingUpdatePayload) =>
    mutation.mutate({
      meeting_id: meetingId,
      data: body,
    });

  const updateMeetingAsync = async (meetingId: string, body: MeetingUpdatePayload) => {
    const result = await mutation.mutateAsync({
      meeting_id: meetingId,
      data: body,
    });
    return result.data;
  };

  const errorMessage = mutation.isError ? formatApiErrorMessage(getParsedErrorDetail(mutation.error)) : undefined;

  return {
    updateMeeting,
    updateMeetingAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data,
  };
};
