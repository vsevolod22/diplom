import {
  type ThreadHistoryResponse,
  useRootGetThreadHistoryApiV1ThreadsThreadId,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { selectAiChatThreadMessagesResponseData } from './thread-query-boundary';

interface UseGetThreadMessagesOptions {
  enabled?: boolean;
  refetchInterval?: false | number;
}

export const useGetThreadMessages = (threadId?: string | null, options: UseGetThreadMessagesOptions = {}) => {
  const isEnabled = Boolean(options.enabled ?? true) && Boolean(threadId);
  return useRootGetThreadHistoryApiV1ThreadsThreadId<ThreadHistoryResponse>(
    {
      thread_id: threadId ?? '',
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: isEnabled,
        staleTime: 0,
        refetchOnWindowFocus: false,
        refetchInterval: options.refetchInterval ?? false,
        select: selectAiChatThreadMessagesResponseData,
      },
    },
  );
};
