import type { AiChatConnectionStatus, AiChatUiMessage } from '../types';

export interface AiChatSocketError {
  error_message: string;
}

export interface AiChatConversationController {
  setStatus: (status: AiChatConnectionStatus) => void;
  clearError: () => void;
  replaceMessages: (messages: AiChatUiMessage[]) => void;
  clearConversation: () => void;
  pushUserMessage: (text: string) => void;
  startAssistantMessage: (id: string) => void;
  completeAssistantMessage: (id: string, text: string) => void;
  failMessage: (id: string, errorMessage: string) => void;
  appendToMessage: (id: string, delta: string) => void;
  reportContextError: (errorMessage: string) => void;
  reportSendFailure: (errorMessage: string) => void;
  reportSocketError: (socketError: AiChatSocketError) => void;
}

export interface UseAiChatConversationStateResult {
  messages: AiChatUiMessage[];
  status: AiChatConnectionStatus;
  error: string | null;
  conversation: AiChatConversationController;
}

export interface UseAiChatThreadHistoryOptions {
  enabled: boolean;
  threadId: string | null;
  shouldHydrate: boolean;
  messages: AiChatUiMessage[];
  onHistoryMessages: (messages: AiChatUiMessage[]) => void;
}

export interface UseAiChatThreadHistoryResult {
  isLoadingHistory: boolean;
}
