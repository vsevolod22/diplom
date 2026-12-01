import { useEffect, useRef, useState } from 'react';

import {
  extractWsEventContext,
  sanitizeWsLogPayload,
} from '@/shared/api/ws/sanitize-ws-log';
import { isWebSocketOpen, parseWsJsonMessage, sendWsJsonMessage } from '@/shared/api/ws/ws-json';
import { useEvent, useWebSocket } from '@/shared/hooks';
import {
  CHAT_MAX_RECONNECT_ATTEMPTS,
  CHAT_PENDING_QUEUE_MAX_SIZE,
  CHAT_RECONNECT_BASE_DELAY_MS,
  CHAT_RECONNECT_MAX_DELAY_MS,
} from '../constants/chat.constants';
import { buildMeetingChatWsUrl } from '../api/chat-websocket.service';
import {
  ChatAction,
  type ChatConnectionStatus,
  type SocketErrorPayload,
  type SocketIncomingMessage,
  type SocketOutgoingMessage,
} from '../types/chat.types';

interface UseMeetingChatSocketOptions {
  meetingId?: string | null;
  accessToken?: string | null;
  enabled?: boolean;
  onConnected?: () => void;
  onSocketError?: (error: SocketErrorPayload) => void;
  onIncomingMessage?: (message: SocketIncomingMessage) => void;
}

interface UseMeetingChatSocketResult {
  status: ChatConnectionStatus;
  sendAction: (action: ChatAction, payload?: Record<string, unknown>) => void;
  requestTree: () => void;
  disconnect: () => void;
}

export const useMeetingChatSocket = ({
  meetingId,
  accessToken,
  enabled = true,
  onConnected,
  onSocketError,
  onIncomingMessage,
}: UseMeetingChatSocketOptions): UseMeetingChatSocketResult => {
  const [status, setStatus] = useState<ChatConnectionStatus>('idle');
  const queueRef = useRef<SocketOutgoingMessage[]>([]);
  const meetingIdRef = useRef<string | null>(meetingId ?? null);
  const isSocketEnabledRef = useRef(false);
  const socketClientRef = useRef<WebSocket | null>(null);

  meetingIdRef.current = meetingId ?? null;
  const isSocketEnabled = Boolean(meetingId && enabled && accessToken);
  isSocketEnabledRef.current = isSocketEnabled;

  const flushQueue = useEvent((socket: WebSocket) => {
    while (queueRef.current.length > 0) {
      const payload = queueRef.current.shift();
      if (!payload) {
        continue;
      }

      const wasSent = sendWsJsonMessage(socket, payload);
      if (!wasSent) {
        queueRef.current.unshift(payload);
        break;
      }
    }
  });

  const sendAction = useEvent((action: ChatAction, payload?: Record<string, unknown>) => {
    const message: SocketOutgoingMessage = { action, payload };
    const socket = socketClientRef.current;

    if (isWebSocketOpen(socket)) {
      const wasSent = sendWsJsonMessage(socket, message);
      if (wasSent) {
        return;
      }
    }

    if (queueRef.current.length >= CHAT_PENDING_QUEUE_MAX_SIZE) {
      queueRef.current.shift();
    }

    queueRef.current.push(message);
  });

  const requestTree = useEvent(() => {
    const activeMeetingId = meetingIdRef.current;
    if (!activeMeetingId) {
      return;
    }

    sendAction(ChatAction.ChatTreeGet, {
      meeting_id: activeMeetingId,
    });
  });

  const resolveSocketUrl = useEvent(() => {
    if (!meetingId || !accessToken) {
      return '';
    }

    try {
      return buildMeetingChatWsUrl(meetingId, accessToken);
    } catch (error) {
      console.error('Failed to build meeting chat websocket URL', sanitizeWsLogPayload(error));
      return '';
    }
  });

  const handleConnected = useEvent((webSocket: WebSocket) => {
    socketClientRef.current = webSocket;
    setStatus('connected');
    onConnected?.();
    flushQueue(webSocket);
    requestTree();
  });

  const handleRetry = useEvent(() => {
    setStatus('reconnecting');
  });

  const handleDisconnected = useEvent(() => {
    socketClientRef.current = null;

    if (!isSocketEnabledRef.current) {
      setStatus('closed');
      return;
    }

    setStatus('reconnecting');
  });

  const handleError = useEvent((event: Event) => {
    const errorContext = extractWsEventContext(event);
    console.error('Chat socket error', errorContext);
    onSocketError?.({
      code: 'SOCKET_ERROR',
      message: 'Ошибка соединения с чатом',
      details: errorContext,
    });
  });

  const handleMessage = useEvent((event: MessageEvent) => {
    const incoming = parseWsJsonMessage<SocketIncomingMessage>(event.data, {
      errorLabel: 'Failed to parse chat message',
    });
    if (!incoming) {
      return;
    }

    onIncomingMessage?.(incoming);
  });

  const { client, open, close } = useWebSocket(resolveSocketUrl, {
    autoConnect: false,
    retry: CHAT_MAX_RECONNECT_ATTEMPTS,
    retryDelayMs: (attempt) =>
      Math.min(
        CHAT_RECONNECT_BASE_DELAY_MS * Math.max(1, attempt),
        CHAT_RECONNECT_MAX_DELAY_MS,
      ),
    onConnected: handleConnected,
    onRetry: handleRetry,
    onDisconnected: handleDisconnected,
    onError: handleError,
    onMessage: handleMessage,
  });

  useEffect(() => {
    socketClientRef.current = client ?? null;
  }, [client]);

  useEffect(() => {
    if (!isSocketEnabled) {
      close();
      queueRef.current = [];
      setStatus('idle');
      return;
    }

    setStatus('connecting');
    open();

    return () => {
      close();
      queueRef.current = [];
    };
  }, [close, isSocketEnabled, open]);

  const disconnect = useEvent(() => {
    close();
    queueRef.current = [];
    setStatus('closed');
  });

  return {
    status,
    sendAction,
    requestTree,
    disconnect,
  };
};
