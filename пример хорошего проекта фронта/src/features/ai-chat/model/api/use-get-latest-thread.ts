import { useRootGetLatestThreadIdByUserApiV1ThreadsByUserUserIdLatest } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import {
  createMissingAiChatLatestThreadState,
  type AiChatLatestThreadState,
  isAiChatLatestThreadNotFoundError,
  selectAiChatLatestThreadResponseData,
} from './thread-query-boundary';

interface UseGetLatestThreadParams {
  userId?: string | null;
  tenantId?: string | null;
  meetingId?: string | null;
  projectId?: string | null;
  enabled?: boolean;
}

export const useGetLatestThreadId = ({
  userId,
  tenantId,
  meetingId,
  projectId,
  enabled = true,
}: UseGetLatestThreadParams) => {
  const isEnabled = Boolean(enabled && userId && tenantId);
  const queryParams = {
    tenant_id: tenantId ?? '',
    ...(meetingId ? { meeting_id: meetingId } : {}),
    ...(projectId ? { project_id: projectId } : {}),
  };

  const query = useRootGetLatestThreadIdByUserApiV1ThreadsByUserUserIdLatest<AiChatLatestThreadState>(
    {
      user_id: userId ?? '',
      params: queryParams,
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: isEnabled,
        staleTime: 0,
        refetchOnWindowFocus: false,
        select: selectAiChatLatestThreadResponseData,
      },
    },
  );

  if (!query.isError || !isAiChatLatestThreadNotFoundError(query.error)) {
    return query;
  }

  return {
    ...query,
    data: createMissingAiChatLatestThreadState(),
    error: undefined,
    isError: false,
    isLoading: false,
    isPending: false,
    isSuccess: true,
    status: 'success' as const,
  };
};
