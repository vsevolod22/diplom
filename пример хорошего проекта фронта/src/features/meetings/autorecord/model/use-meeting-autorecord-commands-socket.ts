import { useEffect } from 'react';

import { extractWsEventContext, sanitizeWsLogPayload, sanitizeWsUrl } from '@/shared/api/ws/sanitize-ws-log';
import { parseWsJsonMessage } from '@/shared/api/ws/ws-json';
import { useEvent, useWebSocket } from '@/shared/hooks';

import {
  buildMeetingAutorecordCommandsWsUrl,
  parseMeetingAutorecordCommandMessage,
  type MeetingAutorecordCommandMessage,
} from './meeting-autorecord-commands.service';

const AUTORECORD_COMMANDS_WS_MAX_RETRY_ATTEMPTS = 6;
const AUTORECORD_COMMANDS_WS_RECONNECT_BASE_DELAY_MS = 1_500;
const AUTORECORD_COMMANDS_WS_RECONNECT_MAX_DELAY_MS = 30_000;

interface UseMeetingAutorecordCommandsSocketOptions {
  accessToken?: string | null;
  onTrigger: (message: MeetingAutorecordCommandMessage) => void;
}

export const useMeetingAutorecordCommandsSocket = ({
  accessToken,
  onTrigger,
}: UseMeetingAutorecordCommandsSocketOptions) => {
  const resolveCommandsWsUrl = useEvent(() => {
    if (!accessToken) {
      console.info('[autorecord] Пропускаем подключение: нет access token');
      return '';
    }

    try {
      const socketUrl = buildMeetingAutorecordCommandsWsUrl(accessToken);
      console.info('[autorecord] Собран адрес канала команд', sanitizeWsUrl(socketUrl));
      return socketUrl;
    } catch (error) {
      console.error('[autorecord] Не удалось собрать адрес канала команд', sanitizeWsLogPayload(error));
      return '';
    }
  });

  const handleConnected = useEvent((socket: WebSocket) => {
    console.info('[autorecord] Канал команд подключен', sanitizeWsUrl(socket.url));
  });

  const handleSocketMessage = useEvent((event: MessageEvent) => {
    console.info('[autorecord] Получено сообщение канала команд', sanitizeWsLogPayload(event.data));
    const parsedMessage = parseWsJsonMessage(event.data, {
      errorLabel: '[autorecord] Не удалось прочитать сообщение канала команд',
    });
    const commandMessage = parseMeetingAutorecordCommandMessage(parsedMessage);

    if (!commandMessage) {
      console.info('[autorecord] Сообщение канала команд проигнорировано');
      return;
    }

    console.info('[autorecord] Принята команда автозаписи', {
      correlationId: commandMessage.correlationId,
      eventKey: commandMessage.eventKey,
      meetingId: commandMessage.payload.meetingId,
      scheduledStartAt: commandMessage.payload.scheduledStartAt,
      provider: commandMessage.payload.provider,
      isDelayed: commandMessage.payload.isDelayed,
      externalEventId: commandMessage.payload.externalEventId ?? null,
    });
    onTrigger(commandMessage);
  });

  const handleSocketError = useEvent((event: Event) => {
    console.error('[autorecord] Ошибка канала команд', extractWsEventContext(event));
  });

  const handleSocketDisconnected = useEvent((event: CloseEvent) => {
    console.warn('[autorecord] Канал команд закрыт', {
      code: event.code,
      reason: event.reason || '<empty>',
      wasClean: event.wasClean,
    });
  });

  const handleSocketRetry = useEvent((attempt: number) => {
    console.info('[autorecord] Повторное подключение канала команд', { attempt });
  });

  const { open, close } = useWebSocket(resolveCommandsWsUrl, {
    autoConnect: false,
    retry: AUTORECORD_COMMANDS_WS_MAX_RETRY_ATTEMPTS,
    retryDelayMs: (attempt) =>
      Math.min(
        AUTORECORD_COMMANDS_WS_RECONNECT_BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1),
        AUTORECORD_COMMANDS_WS_RECONNECT_MAX_DELAY_MS,
      ),
    onConnected: handleConnected,
    onRetry: handleSocketRetry,
    onMessage: handleSocketMessage,
    onError: handleSocketError,
    onDisconnected: handleSocketDisconnected,
  });

  useEffect(() => {
    if (!accessToken) {
      console.info('[autorecord] Закрываем канал команд: пользователь не авторизован');
      close();
      return;
    }

    console.info('[autorecord] Открываем канал команд');
    open();

    return () => {
      console.info('[autorecord] Закрываем канал команд при размонтировании');
      close();
    };
  }, [accessToken, close, open]);
};
