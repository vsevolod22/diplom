import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/actions/Button';

export function CopyPair({ search }: { search: string }) {
  const [message, setMessage] = useState('');
  const copying = useRef(false);
  useLayoutEffect(
    () => () => {
      copying.current = false;
    },
    [],
  );

  async function copy() {
    if (copying.current) {
      return;
    }

    copying.current = true;
    try {
      const url = new URL(window.location.pathname, window.location.origin);
      url.search = search;
      await navigator.clipboard.writeText(url.href);

      if (copying.current) {
        setMessage('Ссылка скопирована.');
      }
    } catch {
      if (!copying.current) {
        return;
      }

      setMessage('');
      toast.error('Не удалось скопировать ссылку. Скопируйте её из адресной строки.', {
        id: 'scan-compare-copy-link',
      });
    } finally {
      copying.current = false;
    }
  }

  return (
    <div className="scan-compare__copy">
      <Button type="button" variant="ghost" onClick={() => void copy()}>
        Скопировать ссылку
      </Button>
      <span role="status">{message}</span>
    </div>
  );
}
