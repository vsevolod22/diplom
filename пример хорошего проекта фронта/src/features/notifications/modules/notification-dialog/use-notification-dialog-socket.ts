import { useEffect, useRef } from 'react';

import { extractWsEventContext, sanitizeWsLogPayload } from '@/shared/api/ws/sanitize-ws-log';
import { parseWsJsonMessage } from '@/shared/api/ws/ws-json';
import { useEvent, useWebSocket } from '@/shared/hooks';
import { buildWsUrl } from '@/shared/api/ws/build-ws-url';
import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';

const NOTIFICATIONS_WS_PATH = '/ws/notifications/';

export interface NotificationSocketMessage {
  event: string;
  payload?: unknown;
  [key: string]: unknown;
}

const buildNotificationsWsUrl = (token: string): string => {
  return buildWsUrl({
    baseUrl: resolveWsBaseUrl(),
    path: NOTIFICATIONS_WS_PATH,
    accessToken: token,
  });
};

const RECONNECT_RESYNC_MIN_DOWNTIME_MS = 8_000;
const RECONNECT_RESYNC_COOLDOWN_MS = 30_000;
const NOTIFICATIONS_WS_MAX_RETRY_ATTEMPTS = 6;
const NOTIFICATIONS_WS_RECONNECT_BASE_DELAY_MS = 1_500;
const NOTIFICATIONS_WS_RECONNECT_MAX_DELAY_MS = 30_000;

const isNotificationSocketMessage = (value: unknown): value is NotificationSocketMessage => {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { event?: unknown }).event === 'string'
  );
};

interface UseNotificationDialogSocketOptions {
  accessToken?: string | null;
  isWsDebugEnabled: boolean;
  onReconnectResync: () => void;
  onMessage: (message: NotificationSocketMessage) => void;
}

export const useNotificationDialogSocket = ({
  accessToken,
  isWsDebugEnabled,
  onReconnectResync,
  onMessage,
}: UseNotificationDialogSocketOptions) => {
  const reconnectStartedAtRef = useRef<number | null>(null);
  const lastReconnectResyncAtRef = useRef(0);
  const reconnectAttemptRef = useRef(0);

  const resolveNotificationsWsUrl = useEvent(() => {
    if (!accessToken) {
      return '';
    }

    try {
      return buildNotificationsWsUrl(accessToken);
    } catch (error) {
      console.error('Failed to build notifications websocket URL', sanitizeWsLogPayload(error));
      return '';
    }
  });

  const handleConnected = useEvent(() => {
    if (reconnectAttemptRef.current > 0) {
      const now = Date.now();
      const reconnectStartedAt = reconnectStartedAtRef.current;
      const downtimeMs = reconnectStartedAt ? now - reconnectStartedAt : 0;
      const sinceLastReconnectResync = now - lastReconnectResyncAtRef.current;
      const shouldResync =
        downtimeMs >= RECONNECT_RESYNC_MIN_DOWNTIME_MS ||
        sinceLastReconnectResync >= RECONNECT_RESYNC_COOLDOWN_MS;

      if (shouldResync) {
        lastReconnectResyncAtRef.current = now;
        onReconnectResync();
      } else if (isWsDebugEnabled) {
        console.info('[notifications] hard-resync-request', {
          reason: 'reconnect',
          mode: 'skipped-short-downtime',
          downtimeMs,
          sinceLastReconnectResync,
        });
      }
    }

    reconnectAttemptRef.current = 0;
    reconnectStartedAtRef.current = null;
  });

  const handleRetry = useEvent((attempt: number) => {
    reconnectAttemptRef.current = attempt;
    if (reconnectStartedAtRef.current === null) {
      reconnectStartedAtRef.current = Date.now();
    }
  });

  const handleSocketMessage = useEvent((event: MessageEvent) => {
    const parsedMessage = parseWsJsonMessage(event.data, {
      errorLabel: 'Failed to parse notification socket message',
    });
    if (!isNotificationSocketMessage(parsedMessage)) {
      return;
    }

    onMessage(parsedMessage);
  });

  const handleSocketError = useEvent((event: Event) => {
    if (reconnectStartedAtRef.current === null) {
      reconnectStartedAtRef.current = Date.now();
    }
    console.error('Notifications WS error', extractWsEventContext(event));
  });

  const handleDisconnected = useEvent(() => {
    if (reconnectStartedAtRef.current === null) {
      reconnectStartedAtRef.current = Date.now();
    }
  });

  const { open, close } = useWebSocket(resolveNotificationsWsUrl, {
    autoConnect: false,
    retry: NOTIFICATIONS_WS_MAX_RETRY_ATTEMPTS,
    retryDelayMs: (attempt) =>
      Math.min(
        NOTIFICATIONS_WS_RECONNECT_BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1),
        NOTIFICATIONS_WS_RECONNECT_MAX_DELAY_MS,
      ),
    onConnected: handleConnected,
    onRetry: handleRetry,
    onMessage: handleSocketMessage,
    onError: handleSocketError,
    onDisconnected: handleDisconnected,
  });

  useEffect(() => {
    if (!accessToken) {
      close();
      reconnectAttemptRef.current = 0;
      reconnectStartedAtRef.current = null;
      return;
    }

    open();

    return () => {
      close();
      reconnectAttemptRef.current = 0;
      reconnectStartedAtRef.current = null;
    };
  }, [accessToken, close, open]);
};
