import type {
  RootGetLatestThreadIdByUserApiV1ThreadsByUserUserIdLatestQueryResponse,
  RootGetThreadHistoryApiV1ThreadsThreadIdQueryResponse,
  RootGetThreadIdsByUserApiV1ThreadsByUserUserIdQueryResponse,
  ThreadHistoryResponse,
  ThreadIdsResponse,
} from '@/shared/api/kubb';
import type { ResponseConfig } from '@/shared/api/request-client';
import { parseApiError } from '@/shared/api/parse-api-error';

export interface AiChatLatestThreadState {
  thread_id: string | null;
}

type AiChatUserThreadsResponse = ResponseConfig<RootGetThreadIdsByUserApiV1ThreadsByUserUserIdQueryResponse>;
type AiChatLatestThreadResponseConfig = ResponseConfig<RootGetLatestThreadIdByUserApiV1ThreadsByUserUserIdLatestQueryResponse>;
type AiChatThreadMessagesResponse = ResponseConfig<RootGetThreadHistoryApiV1ThreadsThreadIdQueryResponse>;

const AI_CHAT_LATEST_THREAD_NOT_FOUND_DETAIL = 'thread not found';

const normalizeAiChatThreadId = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
};

export const selectAiChatThreadsResponseData = (
  response: AiChatUserThreadsResponse,
): ThreadIdsResponse => response.data;

export const selectAiChatLatestThreadResponseData = (
  response: AiChatLatestThreadResponseConfig,
): AiChatLatestThreadState => ({
  thread_id: normalizeAiChatThreadId(response.data.thread_id),
});

export const isAiChatLatestThreadNotFoundError = (error: unknown): boolean => {
  const parsedError = parseApiError(error);
  const normalizedDetail =
    typeof parsedError.detail === 'string' ? parsedError.detail.trim().toLowerCase() : undefined;

  return parsedError.status === 404 && normalizedDetail === AI_CHAT_LATEST_THREAD_NOT_FOUND_DETAIL;
};

export const selectAiChatThreadMessagesResponseData = (
  response: AiChatThreadMessagesResponse,
): ThreadHistoryResponse => response.data;

export const createMissingAiChatLatestThreadState = (): AiChatLatestThreadState => ({
  thread_id: null,
});
