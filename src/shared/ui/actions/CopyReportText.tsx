import { useLayoutEffect, useRef, useState } from 'react';
import { InlineStatus } from '../feedback/InlineStatus';
import { useErrorToast } from '../feedback/useErrorToast';
import { GuardedButton } from './GuardedButton';
import './copy-report-text.css';

type CopyState = 'idle' | 'pending' | 'copied' | 'failed' | 'unavailable';

export function CopyReportText({ label, getText }: { label: string; getText: () => string | null }) {
  const [state, setState] = useState<CopyState>('idle');
  const latest = useRef(getText);
  const operation = useRef<symbol | null>(null);

  useErrorToast(
    state === 'failed'
      ? 'Не удалось скопировать: браузер запретил доступ к буферу обмена.'
      : state === 'unavailable'
        ? 'Данные изменились. Откройте актуальный результат.'
        : null,
  );
  useLayoutEffect(() => {
    latest.current = getText;
  }, [getText]);
  useLayoutEffect(
    () => () => {
      operation.current = null;
    },
    [],
  );

  async function copy() {
    if (operation.current) {
      return;
    }

    const text = latest.current();

    if (text === null) {
      setState('unavailable');

      return;
    }

    const attempt = Symbol();
    operation.current = attempt;
    setState('pending');
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }

    if (operation.current !== attempt) {
      return;
    }

    operation.current = null;

    if (latest.current() !== text) {
      setState('unavailable');
    } else {
      setState(copied ? 'copied' : 'failed');
    }
  }

  return (
    <div className="copy-report-text min-w-0">
      <GuardedButton
        className="copy-report-text__button"
        variant="ghost"
        aria-disabled={state === 'pending' || undefined}
        onClick={() => void copy()}
      >
        {label}
      </GuardedButton>
      <InlineStatus>{state === 'copied' && 'Текст скопирован.'}</InlineStatus>
    </div>
  );
}
