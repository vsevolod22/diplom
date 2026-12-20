import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

/** Defer a background failure until the first visit, then dismiss it when leaving the tab. */
export function useSummaryErrorToast(message: string | null, visible: boolean) {
  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (!message) {
      announced.current = null;

      return;
    }

    if (!visible || announced.current === message) {
      return;
    }

    announced.current = message;
    const id = toast.error(message, { closeButton: true });

    return () => {
      toast.dismiss(id);
    };
  }, [message, visible]);
}
