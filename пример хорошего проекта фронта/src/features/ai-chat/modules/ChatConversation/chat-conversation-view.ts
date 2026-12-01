import type { AiChatUiMessage } from '../../model/types';

export interface AiChatConversationView {
  lastAssistantMessage: AiChatUiMessage | null;
  latestStatusMessage: AiChatUiMessage | null;
  visibleMessages: AiChatUiMessage[];
}

export const deriveAiChatConversationView = (
  messages: AiChatUiMessage[],
): AiChatConversationView => {
  let assistant: AiChatUiMessage | null = null;
  let status: AiChatUiMessage | null = null;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!assistant && message.role === 'assistant') {
      assistant = message;
    }
    if (!status && message.role === 'status') {
      status = message;
    }
    if (assistant && status) {
      break;
    }
  }

  return {
    lastAssistantMessage: assistant,
    latestStatusMessage: status,
    visibleMessages: messages.filter((message) => message.role !== 'status'),
  };
};
