import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, type Location } from 'react-router-dom';
import {
  ChatConsentError,
  readChatConsent,
  saveChatConsent,
  subscribeChatConsent,
} from '@/shared/api/auth/chatConsent';
import { useScanSession } from '@/shared/api/auth/useScanSession';

const consentAnchorId = 'account-chat-consent';
// The private panel can remount during session revalidation without a new route visit.
const handledConsentAnchors = new WeakSet<Location>();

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

type ConsentAction = 'revoke' | 'check';

type State =
  | { status: 'granted'; revision: string }
  | { status: 'checking'; action: ConsentAction | null }
  | { status: Exclude<Status, 'granted' | 'checking'> };

function actionFor(state: State): ConsentAction | null {
  switch (state.status) {
    case 'granted':
    case 'revoking':
    case 'checking-conflict':
      return 'revoke';
    case 'read-error':
    case 'revoke-error':
      return 'check';
    case 'checking':
      return state.action;
    default:
      return null;
  }
}

const messages = {
  checking: 'Проверяем согласие…',
  'checking-conflict': 'Согласие изменилось. Проверяем его состояние…',
  granted: 'Согласие сохранено.',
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
  const location = useLocation();
  const [state, setState] = useState<State>({ status: 'initial' });
  const { status } = state;
  const isError = status === 'read-error' || status === 'revoke-error';
  const isPending = status === 'revoking' || status === 'checking' || status === 'checking-conflict';
  const anchorSettled = status !== 'initial' && !isPending;
  const action = actionFor(state);
  const heading = useRef<HTMLHeadingElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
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
        return { status: 'checking', action: actionFor(previous) };
      });
      void readChatConsent(subject, controller.signal)
        .then(
          ({ policyVersion, revision }) => {
            if (controller.signal.aborted) return;
            if (policyVersion !== null && revision !== null) {
              setState({ status: 'granted', revision });
              return;
            }
            // Hand off before removing the action; never reclaim focus after the user leaves it.
            const button = actionButton.current;
            if (button && button.ownerDocument.activeElement === button) {
              heading.current?.focus({ preventScroll: true });
            }
            setState({ status: 'not-granted' });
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

  useLayoutEffect(() => {
    if (
      location.pathname !== '/account' ||
      location.hash !== `#${consentAnchorId}` ||
      handledConsentAnchors.has(location)
    )
      return;

    // SiteLayout can focus its route container automatically while the panel is still loading.
    const routeContent = document.getElementById('site-content');
    const canTakeFocus = (element: EventTarget | null) =>
      element === document.body ||
      element === document.documentElement ||
      (routeContent !== null && element === routeContent);

    if (!canTakeFocus(document.activeElement)) {
      handledConsentAnchors.add(location);
      return;
    }
    if (anchorSettled) {
      handledConsentAnchors.add(location);
      const target = heading.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      return;
    }

    // Remember interaction even if the selected control loses focus before the GET settles.
    const guard = new AbortController();
    const cancel = () => {
      handledConsentAnchors.add(location);
      guard.abort();
    };
    const options = { capture: true, signal: guard.signal };
    document.addEventListener(
      'focusin',
      (event) => {
        if (!canTakeFocus(event.target)) cancel();
      },
      options,
    );
    document.addEventListener('pointerdown', cancel, options);
    document.addEventListener('keydown', cancel, options);
    window.addEventListener('blur', cancel, { signal: guard.signal });
    return () => guard.abort();
  }, [location, anchorSettled]);

  async function activateAction() {
    if (disabled || read.current || write.current) return;
    if (isError) {
      refresh();
      return;
    }
    if (state.status !== 'granted') return;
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

  const statusClassName =
    status === 'granted' ? 'sr-only' : isError ? 'demo-auth__error' : 'demo-auth__disclosure-description';

  return (
    <section
      id={consentAnchorId}
      className="demo-auth__chat-consent"
      aria-labelledby="account-chat-consent-title"
    >
      <div>
        <h3
          id="account-chat-consent-title"
          className="demo-auth__disclosure-title"
          ref={heading}
          tabIndex={-1}
        >
          Согласие на ИИ-чат
        </h3>
        <p role="status" className={statusClassName}>
          {messages[status]}
        </p>
      </div>
      {action ? (
        <button
          ref={actionButton}
          type="button"
          className="demo-auth__text-link"
          disabled={disabled}
          aria-disabled={isPending || undefined}
          onClick={() => void activateAction()}
          onKeyDown={(event) => {
            // A held activation key must not trigger the action that the check returns.
            if ((event.key === 'Enter' || event.key === ' ') && (isPending || event.repeat)) {
              event.preventDefault();
            }
          }}
        >
          {action === 'revoke' ? 'Отозвать согласие' : 'Проверить согласие'}
        </button>
      ) : null}
    </section>
  );
}
