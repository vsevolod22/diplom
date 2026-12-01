import { useEffect, useRef, useState } from 'react';

import { getRetry } from '@/shared/utils';

import { useEvent } from '../useEvent/useEvent';

/** The use web socket url type */
export type UseWebSocketUrl = (() => string) | string;

/** The use web socket options type */
export interface UseWebSocketOptions {
  /** The list of protocols to use */
  protocols?: Array<'soap' | 'wasm'>;
  /** The number of times to retry the connection */
  retry?: boolean | number;
  /** The callback function that is called when the WebSocket connection is established */
  onConnected?: (webSocket: WebSocket) => void;
  /** The callback function that is called when the WebSocket connection is closed */
  onDisconnected?: (event: CloseEvent, webSocket: WebSocket) => void;
  /** The callback function that is called when an error occurs */
  onError?: (event: Event, webSocket: WebSocket) => void;
  /** The callback function that is called when a message is received */
  onMessage?: (event: MessageEvent, webSocket: WebSocket) => void;
  /** Should the socket connect automatically */
  autoConnect?: boolean;
  /** Enables websocket lifecycle */
  enabled?: boolean;
  /** Delay before reconnect attempt */
  retryDelayMs?: number | ((attempt: number) => number);
  /** Callback for reconnect attempts */
  onRetry?: (attempt: number) => void;
}

/** The use web socket status type */
export type UseWebSocketStatus = 'connected' | 'connecting' | 'disconnected' | 'failed';

/** The use web socket return type */
export interface UseWebSocketReturn {
  /** The WebSocket client */
  client?: WebSocket;
  /** The close function */
  close: WebSocket['close'];
  /** The send function */
  send: WebSocket['send'];
  /** The status of the WebSocket connection */
  status: UseWebSocketStatus;
  /** The open function */
  open: () => void;
}

// reactuse cli initialized
/**
 * @name useWebSocket
 * @description - Hook that connects to a WebSocket server and handles incoming and outgoing messages
 * @category Browser
 * @usage medium
 *
 * @browserapi WebSocket https://developer.mozilla.org/en-US/docs/Web/API/WebSocket
 *
 * @param {UseWebSocketUrl} url The URL of the WebSocket server
 * @param {(webSocket: WebSocket) => void} [options.onConnected] The callback function that is called when the WebSocket connection is established
 * @param {(event: CloseEvent, webSocket: WebSocket) => void} [options.onDisconnected] The callback function that is called when the WebSocket connection is closed
 * @param {(event: Event, webSocket: WebSocket) => void} [options.onError] The callback function that is called when an error occurs
 * @param {(event: MessageEvent, webSocket: WebSocket) => void} [options.onMessage] The callback function that is called when a message is received
 * @param {boolean | number} [options.retry] The number of times to retry the connection
 * @param {Array<'soap' | 'wasm'>} [options.protocols] The list of protocols to use
 * @returns {UseWebSocketReturn} An object with the status, close, send, open, and ws properties
 *
 * @example
 * const { status, close, send, open, client } = useWebSocket('url');
 */
export const useWebSocket = (url: UseWebSocketUrl, options?: UseWebSocketOptions): UseWebSocketReturn => {
  const isEnabled = options?.enabled !== false;
  const shouldAutoConnect = options?.autoConnect !== false;
  const webSocketRef = useRef<WebSocket>(undefined);
  const retryCountRef = useRef(options?.retry ? getRetry(options.retry) : 0);
  const explicityCloseRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [status, setStatus] = useState<UseWebSocketStatus>('disconnected');

  const clearReconnectTimer = useEvent(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  });

  const send = useEvent((data: string | Blob | BufferSource) => {
    webSocketRef.current?.send(data);
  });

  const close = useEvent(() => {
    explicityCloseRef.current = true;
    clearReconnectTimer();
    webSocketRef.current?.close();
  });

  const init = useEvent(() => {
    if (!isEnabled) {
      return;
    }

    const resolvedUrl = typeof url === 'function' ? url() : url;
    if (!resolvedUrl) {
      setStatus('disconnected');
      return;
    }

    clearReconnectTimer();
    webSocketRef.current = new WebSocket(resolvedUrl, options?.protocols);
    setStatus('connecting');

    const webSocket = webSocketRef.current;
    if (!webSocket) return;

    webSocket.onopen = () => {
      setStatus('connected');
      options?.onConnected?.(webSocket);
    };

    webSocket.onerror = (event) => {
      setStatus('failed');
      options?.onError?.(event, webSocket);
    };

    webSocket.onmessage = (event) => options?.onMessage?.(event, webSocket);

    webSocket.onclose = (event) => {
      setStatus('disconnected');
      options?.onDisconnected?.(event, webSocket);
      if (explicityCloseRef.current) return;

      if (retryCountRef.current > 0) {
        const retryAttempt = getRetry(options?.retry ?? false) - retryCountRef.current + 1;
        options?.onRetry?.(retryAttempt);
        retryCountRef.current -= 1;
        const retryDelayMs =
          typeof options?.retryDelayMs === 'function'
            ? options.retryDelayMs(retryAttempt)
            : (options?.retryDelayMs ?? 0);
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          init();
        }, retryDelayMs);
        return;
      }
      retryCountRef.current = options?.retry ? getRetry(options.retry) : 0;
    };
  });

  useEffect(() => {
    retryCountRef.current = options?.retry ? getRetry(options.retry) : 0;
  }, [options?.retry]);

  useEffect(() => {
    if (!isEnabled) {
      close();
      setStatus('disconnected');
      return;
    }

    if (!shouldAutoConnect) {
      return;
    }

    explicityCloseRef.current = false;
    init();
  }, [close, init, isEnabled, shouldAutoConnect, url]);

  useEffect(() => {
    return () => {
      clearReconnectTimer();
      if (!webSocketRef.current) return;
      webSocketRef.current.close();
      webSocketRef.current = undefined;
    };
  }, [clearReconnectTimer]);

  const open = useEvent(() => {
    explicityCloseRef.current = false;
    init();
  });

  return { client: webSocketRef.current, close, open, send, status };
};
