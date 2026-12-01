import { sanitizeWsLogPayload } from './sanitize-ws-log';

interface WsJsonOptions {
  errorLabel?: string;
}

export const isWebSocketOpen = (
  socket: WebSocket | null | undefined,
): socket is WebSocket => {
  return Boolean(socket && socket.readyState === WebSocket.OPEN);
};

export const parseWsJsonMessage = <Message = unknown>(
  data: unknown,
  options?: WsJsonOptions,
): Message | null => {
  if (typeof data !== 'string') {
    return null;
  }

  try {
    return JSON.parse(data) as Message;
  } catch (error) {
    console.error(options?.errorLabel ?? 'Failed to parse WS message', sanitizeWsLogPayload(error));
    return null;
  }
};

export const sendWsJsonMessage = (
  socket: WebSocket,
  payload: unknown,
  options?: WsJsonOptions,
): boolean => {
  try {
    socket.send(JSON.stringify(payload));
    return true;
  } catch (error) {
    console.error(options?.errorLabel ?? 'Failed to send WS message', sanitizeWsLogPayload(error));
    return false;
  }
};
