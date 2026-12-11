import { useEffect } from 'react';
import { toast } from 'sonner';

export function useErrorToast(message: string | null | undefined) {
  useEffect(() => {
    if (!message) return;

    const id = toast.error(message, { closeButton: true });
    return () => {
      toast.dismiss(id);
    };
  }, [message]);
}
