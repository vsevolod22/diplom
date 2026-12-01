import { useEffect } from 'react';

import { useGetThreadMessages } from '../api/use-get-thread-messages';
import {
  type UseAiChatThreadHistoryOptions,
  type UseAiChatThreadHistoryResult,
} from './conversation.types';
import type { AiChatUiMessage } from '../types';
import type { ThreadMessage } from '@/shared/api/kubb';

type NormalizedThreadMessageRole = 'assistant' | 'system' | 'user';

const normalizeThreadMessageRole = (role: ThreadMessage['role']): NormalizedThreadMessageRole | null => {
  const normalized = String(role ?? '').trim().toLowerCase();
  if (normalized.endsWith('assistant')) {
    return 'assistant';
  }
  if (normalized.endsWith('user')) {
    return 'user';
  }
  if (normalized.endsWith('system')) {
    return 'system';
  }
  return null;
};

const normalizeThreadMessageStatus = (status: ThreadMessage['status']): string => {
  return String(status ?? '').trim().toLowerCase();
};

const mapThreadMessageToUiMessage = (message: ThreadMessage): AiChatUiMessage | null => {
  const role = normalizeThreadMessageRole(message.role);
  if (!role || role === 'system') {
    return null;
  }

  return {
    id: message.id,
    role,
    text: message.content ?? '',
    timestamp: message.created_at ?? undefined,
    isStreaming: false,
    disableAnimation: true,
  };
};

const isDefinedUiMessage = (message: AiChatUiMessage | null): message is AiChatUiMessage => {
  return message !== null;
};

export const useAiChatThreadHistory = ({
  enabled,
  threadId,
  shouldHydrate,
  messages,
  onHistoryMessages,
}: UseAiChatThreadHistoryOptions): UseAiChatThreadHistoryResult => {
  const shouldRecoverMissedStream = messages.some(
    (message) => message.role === 'assistant' && !message.text.trim(),
  );
  const { data: threadData, isPending: isLoadingHistory } = useGetThreadMessages(threadId, {
    enabled,
    refetchInterval: shouldRecoverMissedStream ? 1000 : false,
  });

  useEffect(() => {
    if (!enabled || !threadId || !threadData?.messages) {
      return;
    }

    if (threadData.thread_id !== threadId) {
      return;
    }

    const mappedMessages = threadData.messages.map(mapThreadMessageToUiMessage).filter(isDefinedUiMessage);

    if (shouldHydrate) {
      onHistoryMessages(mappedMessages);
      return;
    }

    if (!shouldRecoverMissedStream) {
      return;
    }

    const hasCompletedAssistantMessage = threadData.messages.some(
      (message) =>
        normalizeThreadMessageRole(message.role) === 'assistant' &&
        normalizeThreadMessageStatus(message.status).endsWith('done') &&
        Boolean(message.content?.trim()),
    );
    if (!hasCompletedAssistantMessage) {
      return;
    }

    onHistoryMessages(mappedMessages);
  }, [enabled, messages, onHistoryMessages, shouldHydrate, shouldRecoverMissedStream, threadData, threadId]);

  return {
    isLoadingHistory,
  };
};
