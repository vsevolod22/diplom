import { useCallback, useEffect, useRef } from 'react';
import { useStore } from 'zustand';

import { useGetLatestThreadId } from '../../api/use-get-latest-thread';
import { selectAiChatForceNewThread, selectAiChatThreadId } from './selectors';
import { createAiChatFlowStore, type AiChatFlowStoreApi } from './store';
import {
  type UseAiChatThreadSessionResult,
} from './thread-session.types';

interface UseAiChatThreadSessionOptions {
  enabled: boolean;
  userId?: string | null;
  meetingId?: string | null;
  projectId?: string | null;
  tenantId?: string | null;
  syncLatest: boolean;
  onConversationReset: () => void;
  onTransportDisconnect: () => void;
}

export const useAiChatThreadSession = ({
  enabled,
  userId,
  meetingId,
  projectId,
  tenantId,
  syncLatest,
  onConversationReset,
  onTransportDisconnect,
}: UseAiChatThreadSessionOptions): UseAiChatThreadSessionResult => {
  const flowStoreRef = useRef<AiChatFlowStoreApi | null>(null);
  if (!flowStoreRef.current) {
    flowStoreRef.current = createAiChatFlowStore(null);
  }

  const flowStore = flowStoreRef.current;
  const threadId = useStore(flowStore, selectAiChatThreadId);
  const forceNewThread = useStore(flowStore, selectAiChatForceNewThread);

  const setThreadId = useCallback(
    (nextThreadId: string | null) => {
      flowStore.getState().setThreadId(nextThreadId);
    },
    [flowStore],
  );

  const { data: latestThreadData, isPending: isLoadingLatest } = useGetLatestThreadId({
    userId,
    tenantId,
    meetingId,
    projectId,
    enabled: enabled && syncLatest,
  });

  useEffect(() => {
    const { userSelectedThread, forceNewThread } = flowStore.getState();

    if (
      !enabled ||
      !syncLatest ||
      !latestThreadData ||
      userSelectedThread ||
      forceNewThread
    ) {
      return;
    }

    if (latestThreadData.thread_id === undefined) {
      return;
    }

    const nextThreadId = latestThreadData.thread_id ?? null;
    if (nextThreadId === null && threadId !== null) {
      return;
    }

    if (nextThreadId !== threadId) {
      onConversationReset();
      flowStore.getState().rememberLastUserMessage(null);
      setThreadId(nextThreadId);
    }
  }, [enabled, flowStore, latestThreadData, onConversationReset, setThreadId, syncLatest, threadId]);

  const resetSession = useCallback(() => {
    flowStore.getState().prepareNewThreadSession();
    onConversationReset();
    onTransportDisconnect();
  }, [flowStore, onConversationReset, onTransportDisconnect]);

  const selectThread = useCallback(
    (nextThreadId: string | null) => {
      flowStore.getState().prepareThreadSelection(nextThreadId);
      onConversationReset();
      onTransportDisconnect();
    },
    [flowStore, onConversationReset, onTransportDisconnect],
  );

  const completeForcedThreadSession = useCallback(() => {
    flowStore.getState().completeForcedThreadSession();
  }, [flowStore]);

  return {
    flowStore,
    threadId,
    setThreadId,
    isLoadingLatest,
    resetSession,
    selectThread,
    completeForcedThreadSession,
  };
};
