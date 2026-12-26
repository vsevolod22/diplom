import { useEffect, useId, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';

export function CopyText({ text, label = 'Скопировать текст' }: { text: string; label?: string }) {
  // A changed source must discard feedback and any still-pending clipboard result immediately.
  return <CopyAction key={text} text={text} label={label} />;
}

function CopyAction({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState<'idle' | 'copied'>('idle');
  const request = useRef(0);
  const toastId = useId();
  useEffect(
    () => () => {
      request.current += 1;
      toast.dismiss(toastId);
    },
    [toastId],
  );
  useEffect(() => {
    if (status !== 'copied') {
      return;
    }

    const timer = window.setTimeout(() => setStatus('idle'), 2000);

    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    const currentRequest = ++request.current;
    setStatus('idle');
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }

      await navigator.clipboard.writeText(text);

      if (currentRequest === request.current) {
        toast.dismiss(toastId);
        setStatus('copied');
      }
    } catch {
      if (currentRequest === request.current) {
        toast.error('Не удалось скопировать. Выделите текст и скопируйте вручную.', {
          id: toastId,
          closeButton: true,
        });
      }
    }
  }

  return (
    <span className="scan-markdown__copy-action" data-copy-status={status}>
      <button
        type="button"
        className="scan-markdown__copy"
        aria-label={label}
        title={status === 'copied' ? 'Скопировано' : label}
        onClick={() => {
          void copy();
        }}
      >
        {status === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        <span className="scan-markdown__sr-only">{label}</span>
      </button>{' '}
      <span className="scan-markdown__sr-only" role="status" aria-atomic="true">
        {status === 'copied' ? 'Скопировано' : ''}
      </span>
    </span>
  );
}
