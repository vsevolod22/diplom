import {
  type ThreadIdsResponse,
  useRootGetThreadIdsByUserApiV1ThreadsByUserUserId,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { selectAiChatThreadsResponseData } from './thread-query-boundary';

interface UseGetUserThreadsParams {
  userId?: string | null;
  tenantId?: string | null;
  meetingId?: string | null;
  projectId?: string | null;
  limit?: number;
  offset?: number;
  enabled?: boolean;
}

export const useGetUserThreads = ({
  userId,
  tenantId,
  meetingId,
  projectId,
  limit = 50,
  offset = 0,
  enabled = true,
}: UseGetUserThreadsParams) => {
  const isEnabled = Boolean(enabled && userId && tenantId);
  const queryParams = {
    tenant_id: tenantId ?? '',
    ...(meetingId ? { meeting_id: meetingId } : {}),
    ...(projectId ? { project_id: projectId } : {}),
    limit,
    offset,
  };

  return useRootGetThreadIdsByUserApiV1ThreadsByUserUserId<ThreadIdsResponse>(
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
        select: selectAiChatThreadsResponseData,
      },
    },
  );
};
