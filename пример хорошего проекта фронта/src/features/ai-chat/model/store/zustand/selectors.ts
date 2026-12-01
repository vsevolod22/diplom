import type { AiChatFlowStoreState } from './store';

export const selectAiChatThreadId = (state: AiChatFlowStoreState) => state.threadId;

export const selectAiChatForceNewThread = (state: AiChatFlowStoreState) => state.forceNewThread;

export const selectAiChatLastUserMessage = (state: AiChatFlowStoreState) =>
  state.lastUserMessage;
