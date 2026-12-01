import { useEffect, useRef } from 'react';

import { buildWsUrl } from '@/shared/api/ws/build-ws-url';
import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';
import i18n from '@/shared/config/i18n/i18n';
import { extractWsEventContext, sanitizeWsLogPayload } from '@/shared/api/ws/sanitize-ws-log';
import { isWebSocketOpen, parseWsJsonMessage, sendWsJsonMessage } from '@/shared/api/ws/ws-json';
import { useEvent, useWebSocket } from '@/shared/hooks';
import { buildAiChatConnectionSignature } from '../api/utils/ai-chat-connection-signature';
import { type AiChatIncomingMessage } from '../types';
import type {
  AiChatTransportConnectOptions,
  AiChatTransportSocketController,
  UseAiChatTransportConversationController,
  UseAiChatTransportOptions,
  UseAiChatTransportResult,
} from './types';
import { handleAiChatIncomingMessage } from './handle-ai-chat-incoming-message';

const AI_CHAT_WS_PATH = '/ws/chat';
const RECONNECT_BASE_DELAY_MS = 1000;
const RECONNECT_MAX_DELAY_MS = 5000;
const MAX_RECONNECT_ATTEMPTS = 5;

const resolveAiChatWsBaseUrl = (explicitBase?: string | null): string => {
  return resolveWsBaseUrl({
    explicitBaseUrl: explicitBase,
    allowWindowLocationFallback: true,
  });
};

const buildAiChatWsUrl = (
  threadId: string,
  accessToken: string | null,
  explicitBase?: string | null,
) => {
  const encodedThreadId = encodeURIComponent(threadId);
  return buildWsUrl({
    baseUrl: resolveAiChatWsBaseUrl(explicitBase),
    path: `${AI_CHAT_WS_PATH}/${encodedThreadId}`,
    accessToken: accessToken ?? undefined,
  });
};

interface UseAiChatSocketRuntimeOptions {
  endpoint?: string | null;
  accessToken?: string | null;
  session: UseAiChatTransportOptions['session'];
  conversation: UseAiChatTransportConversationController;
}

interface UseAiChatSocketRuntimeResult {
  connectTransportSession: (
    threadId: string,
    options?: AiChatTransportConnectOptions,
  ) => AiChatTransportSocketController;
  disconnectTransport: (clearThread?: boolean) => void;
}

const useAiChatSocketRuntime = ({
  endpoint,
  accessToken,
  session,
  conversation,
}: UseAiChatSocketRuntimeOptions): UseAiChatSocketRuntimeResult => {
  const connectionSignatureRef = useRef<string | null>(null);
  const currentThreadIdRef = useRef<string | null>(null);
  const pendingSubscriptionRef = useRef<string | null>(null);
  const retryAttemptRef = useRef(0);
  const socketClientRef = useRef<WebSocket | null>(null);

  const subscribe = useEvent((assistantMessageId: string) => {
    const socket = socketClientRef.current;
    if (!isWebSocketOpen(socket)) {
      pendingSubscriptionRef.current = assistantMessageId;
      return;
    }

    const wasSent = sendWsJsonMessage(
      socket,
      {
        type: 'subscribe',
        message_id: assistantMessageId,
      },
      { errorLabel: 'Failed to send subscribe' },
    );

    if (wasSent) {
      pendingSubscriptionRef.current = null;
    }
  });

  const handleIncoming = useEvent((incoming: AiChatIncomingMessage) => {
    handleAiChatIncomingMessage({
      incoming,
      session,
      conversation,
    });
  });

  const resolveSocketUrl = useEvent(() => {
    const currentThreadId = currentThreadIdRef.current;
    if (!currentThreadId) {
      return '';
    }

    try {
      return buildAiChatWsUrl(currentThreadId, accessToken ?? null, endpoint);
    } catch (error) {
      console.error('Failed to build AI chat websocket URL', sanitizeWsLogPayload(error));
      return '';
    }
  });

  const { client, open, close } = useWebSocket(resolveSocketUrl, {
    autoConnect: false,
    retry: MAX_RECONNECT_ATTEMPTS,
    retryDelayMs: (attempt) =>
      Math.min(
        RECONNECT_BASE_DELAY_MS * Math.pow(1.5, Math.max(0, attempt - 1)),
        RECONNECT_MAX_DELAY_MS,
      ),
    onConnected: (webSocket) => {
      socketClientRef.current = webSocket;
      retryAttemptRef.current = 0;
      conversation.setStatus('connected');

      if (pendingSubscriptionRef.current) {
        subscribe(pendingSubscriptionRef.current);
      }
    },
    onRetry: (attempt) => {
      retryAttemptRef.current = attempt;
      conversation.setStatus('reconnecting');
    },
    onMessage: (event) => {
      const incoming = parseWsJsonMessage<AiChatIncomingMessage>(event.data, {
        errorLabel: 'Failed to parse WS message',
      });
      if (!incoming) {
        return;
      }

      handleIncoming(incoming);
    },
    onError: (event) => {
      console.error('WS Error', extractWsEventContext(event));
    },
    onDisconnected: () => {
      socketClientRef.current = null;

      if (!currentThreadIdRef.current) {
        conversation.setStatus('closed');
        return;
      }

      if (retryAttemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
        conversation.setStatus('error');
        conversation.reportSocketError({
          error_message: i18n.t('ai-chat:socket.reconnect_failed', {
            defaultValue: 'Не удалось восстановить соединение',
          }),
        });
        return;
      }

      conversation.setStatus('reconnecting');
    },
  });

  useEffect(() => {
    socketClientRef.current = client ?? null;
  }, [client]);

  const disconnectTransport = useEvent((clearThread = true) => {
    if (clearThread) {
      currentThreadIdRef.current = null;
      pendingSubscriptionRef.current = null;
      retryAttemptRef.current = 0;
      connectionSignatureRef.current = null;
    }

    close();

    if (clearThread) {
      conversation.setStatus('closed');
    }
  });

  const connectTransportSession = useEvent(
    (threadId: string, options?: AiChatTransportConnectOptions): AiChatTransportSocketController => {
      const nextConnectionSignature = buildAiChatConnectionSignature({
        threadId,
        accessToken,
        endpoint,
      });
      const shouldForceConnect = Boolean(options?.force);

      if (!shouldForceConnect && connectionSignatureRef.current === nextConnectionSignature) {
        return { subscribe };
      }

      if (currentThreadIdRef.current && currentThreadIdRef.current !== threadId) {
        pendingSubscriptionRef.current = null;
      }

      connectionSignatureRef.current = nextConnectionSignature;
      currentThreadIdRef.current = threadId;

      conversation.setStatus(retryAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
      open();

      return { subscribe };
    },
  );

  return {
    connectTransportSession,
    disconnectTransport,
  };
};

export const useAiChatTransport = ({
  setDisconnectHandler,
  disconnectTransportSession,
  enabled,
  endpoint,
  accessToken,
  session,
  conversation,
}: UseAiChatTransportOptions): UseAiChatTransportResult => {
  const { connectTransportSession, disconnectTransport } = useAiChatSocketRuntime({
    endpoint,
    accessToken,
    session,
    conversation,
  });

  useEffect(() => {
    setDisconnectHandler(() => {
      disconnectTransport(true);
    });

    return () => {
      setDisconnectHandler(() => undefined);
      disconnectTransport(true);
    };
  }, [disconnectTransport, setDisconnectHandler]);

  useEffect(() => {
    if (!enabled || !session.threadId) {
      disconnectTransportSession();
      return;
    }

    connectTransportSession(session.threadId);
  }, [connectTransportSession, disconnectTransportSession, enabled, session.threadId]);

  return {
    connectTransportSession,
  };
};
