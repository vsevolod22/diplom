import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  ChatConsentError,
  readChatConsent,
  saveChatConsent,
  subscribeChatConsent,
} from '@/shared/api/auth/chatConsent';
import { useScanSession } from '@/shared/api/auth/useScanSession';

type Status =
  | 'initial'
  | 'missing'
  | 'checking'
  | 'checking-conflict'
  | 'granted'
  | 'not-granted'
  | 'revoking'
  | 'read-error'
  | 'revoke-error';

type State = { status: Exclude<Status, 'granted'> } | { status: 'granted'; revision: string };

const messages = {
  checking: 'Проверяем согласие…',
  'checking-conflict': 'Согласие изменилось. Проверяем его состояние…',
  granted: 'Согласие сохранено. Если условия изменятся, чат запросит его заново.',
  'not-granted': 'Согласие не сохранено. Дать согласие на действующие условия можно только в чате.',
  revoking: 'Отзываем согласие…',
  'read-error': 'Не удалось проверить согласие. Его состояние неизвестно.',
  'revoke-error': 'Не удалось подтвердить отзыв. Проверьте состояние согласия.',
};

type Props = { subject: string; disabled?: boolean };

export function ChatConsentPanel({ subject, disabled }: Props) {
  const session = useScanSession();
  if (!subject || session.subject !== subject) return null;
  return <ChatConsentScope key={session.generation} subject={subject} disabled={disabled} />;
}

function ChatConsentScope({ subject, disabled }: Props) {
  const [state, setState] = useState<State>({ status: 'initial' });
  const { status } = state;
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);

  const refresh = useCallback(
    (reason?: 'conflict') => {
      read.current?.abort();
      const controller = new AbortController();
      read.current = controller;
      setState((previous) => {
        if (reason === 'conflict') return { status: 'checking-conflict' };
        if (previous.status === 'initial' || previous.status === 'missing') return previous;
        return { status: 'checking' };
      });
      void readChatConsent(subject, controller.signal)
        .then(
          ({ policyVersion, revision }) => {
            if (controller.signal.aborted) return;
            setState(
              policyVersion !== null && revision !== null
                ? { status: 'granted', revision }
                : { status: 'not-granted' },
            );
          },
          (error: unknown) => {
            if (controller.signal.aborted) return;
            setState({
              status: error instanceof ChatConsentError && error.status === 404 ? 'missing' : 'read-error',
            });
          },
        )
        .finally(() => {
          if (read.current === controller) read.current = null;
        });
    },
    [subject],
  );

  useLayoutEffect(() => {
    const unsubscribe = subscribeChatConsent((owner) => {
      if (owner === subject && !write.current) refresh();
    });
    refresh();
    return () => {
      unsubscribe();
      read.current?.abort();
      write.current?.abort();
      read.current = null;
      write.current = null;
    };
  }, [subject, refresh]);

  async function revoke() {
    if (disabled || state.status !== 'granted' || read.current || write.current) return;
    const controller = new AbortController();
    write.current = controller;
    setState({ status: 'revoking' });
    try {
      await saveChatConsent(subject, null, state.revision, controller.signal);
      // Re-read after the write in case a different tab also changed consent while it was in flight.
      if (!controller.signal.aborted) refresh();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ChatConsentError && error.code === 'CHAT_CONSENT_CHANGED') {
        refresh('conflict');
        return;
      }
      setState({
        status: error instanceof ChatConsentError && error.status === 404 ? 'missing' : 'revoke-error',
      });
    } finally {
      if (write.current === controller) write.current = null;
    }
  }

  if (status === 'initial' || status === 'missing') return null;
  const canRevoke = status === 'granted' || status === 'revoking';
  const canRetry = status === 'read-error' || status === 'revoke-error';

  return (
    <section
      id="account-chat-consent"
      className="demo-auth__chat-consent"
      aria-labelledby="account-chat-consent-title"
    >
      <div>
        <h3 id="account-chat-consent-title" className="demo-auth__disclosure-title">
          Согласие на ИИ-чат
        </h3>
        <p role="status" className="demo-auth__disclosure-description">
          {messages[status]}
        </p>
      </div>
      {canRevoke ? (
        <button
          type="button"
          className="demo-auth__text-link"
          onClick={() => void revoke()}
          disabled={disabled || status === 'revoking'}
        >
          Отозвать согласие
        </button>
      ) : null}
      {canRetry ? (
        <button type="button" className="demo-auth__text-link" onClick={() => refresh()} disabled={disabled}>
          Проверить согласие
        </button>
      ) : null}
    </section>
  );
}
