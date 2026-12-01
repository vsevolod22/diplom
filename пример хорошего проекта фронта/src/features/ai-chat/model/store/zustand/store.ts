import { createStore } from 'zustand/vanilla';

import {
  completeAiChatForcedThreadSession,
  createAiChatSessionState,
  prepareAiChatContextChange,
  prepareAiChatNewThreadSession,
  prepareAiChatThreadSelection,
  rememberAiChatLastUserMessage,
  type AiChatSessionState,
} from '../session-machine/chat-session-machine';

export interface AiChatFlowStoreState extends AiChatSessionState {
  threadId: string | null;
  setThreadId: (threadId: string | null) => void;
  rememberLastUserMessage: (text: string | null) => void;
  prepareContextChange: () => void;
  prepareThreadSelection: (threadId: string | null) => void;
  prepareNewThreadSession: () => void;
  completeForcedThreadSession: () => void;
}

export type AiChatFlowStoreApi = ReturnType<typeof createAiChatFlowStore>;

export const createAiChatFlowStore = (initialThreadId: string | null = null) =>
  createStore<AiChatFlowStoreState>()((set) => ({
    threadId: initialThreadId,
    ...createAiChatSessionState(),
    setThreadId: (threadId) => {
      set({ threadId });
    },
    rememberLastUserMessage: (text) => {
      set((state) => rememberAiChatLastUserMessage(state, text));
    },
    prepareContextChange: () => {
      set((state) => prepareAiChatContextChange(state));
    },
    prepareThreadSelection: (threadId) => {
      set((state) => {
        return {
          threadId,
          ...prepareAiChatThreadSelection(state),
        };
      });
    },
    prepareNewThreadSession: () => {
      set((state) => {
        return {
          threadId: null,
          ...prepareAiChatNewThreadSession(state, state.threadId),
        };
      });
    },
    completeForcedThreadSession: () => {
      set((state) => completeAiChatForcedThreadSession(state));
    },
  }));
