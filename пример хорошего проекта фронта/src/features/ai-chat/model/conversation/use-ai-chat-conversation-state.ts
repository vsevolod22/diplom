import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';

import i18n from '@/shared/config/i18n/i18n';
import {
  type AiChatConversationController,
  type AiChatSocketError,
  type UseAiChatConversationStateResult,
} from './conversation.types';
import {
  type AiChatConnectionStatus,
  type AiChatUiMessage,
  type AiChatUiMessageRole,
} from '../types';

const createAiChatMessageId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();

const buildAiChatUiMessage = (
  role: AiChatUiMessageRole,
  text: string,
  options?: {
    id?: string;
    isStreaming?: boolean;
    disableAnimation?: boolean;
  },
): AiChatUiMessage => ({
  id: options?.id ?? createAiChatMessageId(),
  role,
  text,
  timestamp: new Date().toISOString(),
  isStreaming: options?.isStreaming,
  disableAnimation: options?.disableAnimation,
});

export const useAiChatConversationState = (): UseAiChatConversationStateResult => {
  const [messages, setMessages] = useState<AiChatUiMessage[]>([]);
  const [status, setStatus] = useState<AiChatConnectionStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const replaceMessages = useCallback((nextMessages: AiChatUiMessage[]) => {
    setMessages(nextMessages);
  }, []);

  const clearConversation = useCallback(() => {
    setMessages([]);
    clearError();
  }, [clearError]);

  const pushUserMessage = useCallback((text: string) => {
    setMessages((prev) => [...prev, buildAiChatUiMessage('user', text)]);
  }, []);

  const startAssistantMessage = useCallback((id: string) => {
    setMessages((prev) => [
      ...prev,
      buildAiChatUiMessage('assistant', '', {
        id,
        isStreaming: true,
      }),
    ]);
  }, []);

  const appendToMessage = useCallback((id: string, delta: string) => {
    setMessages((prev) =>
      prev.map((message) => (message.id === id ? { ...message, text: message.text + delta } : message)),
    );
  }, []);

  const completeAssistantMessage = useCallback((id: string, text: string) => {
    setMessages((prev) =>
      prev.map((message) =>
        message.id === id ? { ...message, isStreaming: false, text } : message,
      ),
    );
  }, []);

  const failMessage = useCallback((id: string, errorMessage: string) => {
    setMessages((prev) =>
      prev.map((message) =>
        message.id === id
          ? {
              ...message,
              role: 'error',
              text: errorMessage,
              isStreaming: false,
            }
          : message,
      ),
    );
    toast.error(errorMessage);
  }, []);

  const reportContextError = useCallback((errorMessage: string) => {
    setError(errorMessage);
    toast.error(errorMessage);
  }, []);

  const reportSendFailure = useCallback((errorMessage: string) => {
    setError(errorMessage);
    setMessages((prev) => [...prev, buildAiChatUiMessage('error', errorMessage)]);
  }, []);

  const reportSocketError = useCallback((socketError: AiChatSocketError) => {
    const errorMessage =
      socketError.error_message ||
      i18n.t('ai-chat:socket.connection_error', {
        defaultValue: 'AI chat connection error',
      });

    setError(errorMessage);
    toast.error(errorMessage);
  }, []);

  const conversation = useMemo<AiChatConversationController>(
    () => ({
      setStatus,
      clearError,
      replaceMessages,
      clearConversation,
      pushUserMessage,
      startAssistantMessage,
      completeAssistantMessage,
      failMessage,
      appendToMessage,
      reportContextError,
      reportSendFailure,
      reportSocketError,
    }),
    [
      appendToMessage,
      clearConversation,
      clearError,
      completeAssistantMessage,
      failMessage,
      pushUserMessage,
      replaceMessages,
      reportContextError,
      reportSendFailure,
      reportSocketError,
      setStatus,
      startAssistantMessage,
    ],
  );

  return {
    messages,
    status,
    error,
    conversation,
  };
};
