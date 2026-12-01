import { useCallback, useMemo } from 'react';
import { useStore } from 'zustand';

import { useGetUserThreads } from '../../model/api/use-get-user-threads';
import { useAiChatConversationState } from '../../model/conversation/use-ai-chat-conversation-state';
import { useAiChatThreadHistory } from '../../model/conversation/use-ai-chat-thread-history';
import { useAiChatThreadSession } from '../../model/store/zustand/use-ai-chat-thread-session';
import { selectAiChatLastUserMessage } from '../../model/store/zustand/selectors';
import { useAiChatSend } from '../../model/transport/use-ai-chat-send';
import { useAiChatTransport } from '../../model/transport/use-ai-chat-socket-runtime';
import { useAiChatTransportControl } from '../../model/transport/use-ai-chat-transport-control';
import { deriveAiChatConversationView } from '../ChatConversation/chat-conversation-view';

interface UseAskAiWidgetViewOptions {
  open: boolean;
  activeTab: 'chat' | 'threads';
  accessToken?: string | null;
  endpoint?: string | null;
  userId?: string | null;
  meetingId?: string | null;
  projectId?: string | null;
  tenantId?: string | null;
}

export const useAskAiWidgetView = ({
  open,
  activeTab,
  accessToken,
  endpoint,
  userId,
  meetingId,
  projectId,
  tenantId,
}: UseAskAiWidgetViewOptions) => {
  const { messages, status, error, conversation } = useAiChatConversationState();
  const { setDisconnectHandler, disconnectTransportSession } = useAiChatTransportControl();
  const {
    flowStore,
    threadId,
    setThreadId,
    resetSession,
    selectThread,
    completeForcedThreadSession,
  } = useAiChatThreadSession({
    enabled: open,
    userId,
    meetingId,
    projectId,
    tenantId,
    syncLatest: true,
    onConversationReset: conversation.clearConversation,
    onTransportDisconnect: disconnectTransportSession,
  });

  const session = useMemo(
    () => ({
      flowStore,
      threadId,
      setThreadId,
      completeForcedThreadSession,
    }),
    [completeForcedThreadSession, flowStore, setThreadId, threadId],
  );
  const lastUserMessage = useStore(flowStore, selectAiChatLastUserMessage);

  useAiChatThreadHistory({
    enabled: open,
    threadId,
    shouldHydrate: messages.length === 0,
    messages,
    onHistoryMessages: conversation.replaceMessages,
  });

  const { connectTransportSession } = useAiChatTransport({
    setDisconnectHandler,
    disconnectTransportSession,
    enabled: open,
    endpoint,
    accessToken,
    session,
    conversation,
  });

  const { isSending, send, retryLast } = useAiChatSend({
    context: {
      meetingId,
      projectId,
      tenantId,
      userId,
    },
    session,
    conversation,
    connectTransportSession,
  });

  const threadsEnabled = open && activeTab === 'threads';
  const { data: threadsData, isPending: isThreadsLoading } = useGetUserThreads({
    userId,
    tenantId,
    meetingId,
    projectId,
    enabled: threadsEnabled,
  });
  const threadIds = useMemo(() => threadsData?.thread_ids ?? [], [threadsData?.thread_ids]);

  const { lastAssistantMessage, latestStatusMessage, visibleMessages } = useMemo(
    () => deriveAiChatConversationView(messages),
    [messages],
  );
  const reloadSession = useCallback(() => {
    if (!threadId) {
      resetSession();
      return;
    }

    conversation.clearError();
    conversation.setStatus('idle');
    disconnectTransportSession();
    connectTransportSession(threadId, { force: true });
  }, [
    connectTransportSession,
    conversation,
    disconnectTransportSession,
    resetSession,
    threadId,
  ]);

  const isConnecting = status === 'connecting' || status === 'reconnecting';
  const isChatBusy = isSending || status === 'connecting';

  return {
    threadId,
    status,
    error,
    isSending: isChatBusy,
    send,
    retryLast,
    canRetry: Boolean(lastUserMessage),
    reloadSession,
    resetSession,
    selectThread,
    threadIds,
    isThreadsLoading,
    lastAssistantMessage,
    latestStatusMessage,
    visibleMessages,
    isConnecting,
    isInputDisabled: isSending || isConnecting,
  };
};
