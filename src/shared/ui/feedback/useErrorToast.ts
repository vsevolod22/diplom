import { useEffect, useLayoutEffect, useRef } from 'react';
import { toast } from 'sonner';

export function useErrorToast(message: string | null | undefined, retry?: () => void, label = 'Повторить') {
  const action = useRef(retry);
  useLayoutEffect(() => {
    action.current = retry;

    return () => {
      action.current = undefined;
    };
  }, [retry]);
  const canRetry = Boolean(retry);
  useEffect(() => {
    if (!message) {
      return;
    }

    const id = toast.error(message, {
      closeButton: true,
      ...(canRetry ? { action: { label, onClick: () => action.current?.() } } : {}),
    });

    return () => {
      toast.dismiss(id);
    };
  }, [message, canRetry, label]);
}
