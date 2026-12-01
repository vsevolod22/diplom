import { useQueryClient } from '@tanstack/react-query';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { useMeetingsCreateMeetingApiV1Meeting } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import type { MeetingCreateDTO } from '@/shared/api/kubb/types';
import { isMeetingListQueryKey, isProjectMeetingsQueryKey } from './meeting-query-keys';

type MeetingCreatePayload = MeetingCreateDTO;

export const useCreateMeeting = () => {
  const queryClient = useQueryClient();

  const mutation = useMeetingsCreateMeetingApiV1Meeting({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({
            predicate: (query) => isMeetingListQueryKey(query.queryKey),
          }),
          queryClient.invalidateQueries({
            predicate: (query) => isProjectMeetingsQueryKey(query.queryKey),
          }),
        ]);
      },
    },
  });

  const createMeeting = (body: MeetingCreatePayload): void => {
    mutation.mutate({
      data: body,
    });
  };

  const createMeetingAsync = async (body: MeetingCreatePayload) => {
    const response = await mutation.mutateAsync({
      data: body,
    });

    return response.data;
  };

  const errorMessage = mutation.isError ? formatApiErrorMessage(getParsedErrorDetail(mutation.error)) : undefined;

  return {
    createMeeting,
    createMeetingAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data?.data,
  };
};
