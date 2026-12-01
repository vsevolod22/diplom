import { useEffect, useRef } from 'react';

import { useEvent } from '@/shared/hooks';
import type { UseAiChatTransportControlResult } from './types';

export const useAiChatTransportControl = (): UseAiChatTransportControlResult => {
  const disconnectHandlerRef = useRef<() => void>(() => undefined);

  const setDisconnectHandler = useEvent((handler: () => void) => {
    disconnectHandlerRef.current = handler;
  });

  const disconnectTransportSession = useEvent(() => {
    disconnectHandlerRef.current();
  });

  useEffect(() => {
    return () => {
      disconnectHandlerRef.current = () => undefined;
    };
  }, []);

  return {
    setDisconnectHandler,
    disconnectTransportSession,
  };
};
