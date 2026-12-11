import { useId, useLayoutEffect, useRef, useState } from 'react';
import { InlineStatus } from '../feedback/InlineStatus';
import { useErrorToast } from '../feedback/useErrorToast';
import { GuardedButton } from './GuardedButton';

type CopyState =
  | { kind: 'idle' | 'pending' | 'copied' | 'unavailable' }
  | { kind: 'manual'; text: string };

export function CopyReportText({ label, getText }: { label: string; getText: () => string | null }) {
  const previewId = useId();
  const [state, setState] = useState<CopyState>({ kind: 'idle' });
  const latest = useRef(getText);
  const operation = useRef<symbol | null>(null);

  useErrorToast(
    state.kind === 'manual' ? 'Не удалось скопировать' :
      state.kind === 'unavailable' ? 'Данные изменились. Откройте актуальный результат.' : null,
  );
  useLayoutEffect(() => {
    latest.current = getText;
  }, [getText]);
  useLayoutEffect(() => () => {
    operation.current = null;
  }, []);

  async function copy() {
    if (operation.current) return;
    const text = latest.current();
    if (text === null) {
      setState({ kind: 'unavailable' });
      return;
    }

    const attempt = Symbol();
    operation.current = attempt;
    setState({ kind: 'pending' });
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // In an embedded or restricted browser, offer the same validated text for manual copy.
    }
    if (operation.current !== attempt) return;
    operation.current = null;
    if (latest.current() !== text) {
      setState({ kind: 'unavailable' });
    } else {
      setState(copied ? { kind: 'copied' } : { kind: 'manual', text });
    }
  }

  return (
    <div className="min-w-0">
      <GuardedButton aria-disabled={state.kind === 'pending' || undefined} onClick={() => void copy()}>
        {label}
      </GuardedButton>
      <InlineStatus>{state.kind === 'copied' && 'Текст скопирован.'}</InlineStatus>
      {state.kind === 'manual' && (
        <div>
          <label htmlFor={previewId}>Текст для ручного копирования</label>
          <textarea id={previewId} className="block w-full max-w-full" readOnly rows={5} value={state.text} />
        </div>
      )}
    </div>
  );
}
