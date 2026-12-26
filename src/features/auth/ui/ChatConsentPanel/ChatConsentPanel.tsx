import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Link, useLocation, type Location } from 'react-router-dom';
import {
  ChatConsentError,
  readChatConsent,
  saveChatConsent,
  subscribeChatConsent,
} from '@/shared/api/auth/chatConsent';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';

const consentAnchorId = 'account-chat-consent';
// The private panel can remount during session revalidation without a new route visit.
const handledConsentAnchors = new WeakSet<Location>();

function handleConsentAnchor(
  location: Location,
  settled: boolean,
  heading: RefObject<HTMLHeadingElement | null>,
) {
  if (
    location.pathname !== '/account' ||
    location.hash !== `#${consentAnchorId}` ||
    handledConsentAnchors.has(location)
  ) {
    return;
  }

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

  if (settled) {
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
      if (!canTakeFocus(event.target)) {
        cancel();
      }
    },
    options,
  );
  document.addEventListener('pointerdown', cancel, options);
  document.addEventListener('keydown', cancel, options);
  window.addEventListener('blur', cancel, { signal: guard.signal });

  return () => guard.abort();
}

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
  | {
      status: 'granted';
      revision: string;
    }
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
  'checking-conflict': 'Согласие изменилось. Проверяем состояние…',
  granted: 'Согласие сохранено.',
  'not-granted': 'Согласие не сохранено.',
  revoking: 'Отзываем согласие…',
  'read-error': 'Не удалось проверить согласие.',
  'revoke-error': 'Не удалось подтвердить отзыв.',
};

type RevocationResult = 'revoked' | 'conflict' | 'missing' | 'unknown';

function revocationFailure(error: unknown): RevocationResult {
  if (!(error instanceof ChatConsentError)) {
    return 'unknown';
  }

  if (error.code === 'CHAT_CONSENT_CHANGED') {
    return 'conflict';
  }

  return error.status === 404 ? 'missing' : 'unknown';
}

export type ChatConsentRevocation = {
  generation: number;
  previousRevision: string;
  controller: AbortController;
  result: Promise<RevocationResult>;
};
type Props = {
  subject: string;
  disabled?: boolean;
  pendingRevocation?: RefObject<ChatConsentRevocation | null>;
  onLeaveRiskChange?: (generation: number | null) => void;
};

export function ChatConsentPanel(props: Props) {
  const session = useScanSession();

  if (!props.subject || session.subject !== props.subject) {
    return null;
  }

  return <ChatConsentScope key={session.generation} {...props} generation={session.generation} />;
}

function ChatConsentScope({
  subject,
  disabled,
  generation,
  pendingRevocation,
  onLeaveRiskChange,
}: Props & { generation: number }) {
  const location = useLocation();
  const localRevocation = useRef<ChatConsentRevocation | null>(null);
  const operation = pendingRevocation ?? localRevocation;
  const existing = operation.current?.generation === generation ? operation.current : null;
  const [revocation, setRevocation] = useState(existing);
  const [state, setState] = useState<State>({ status: existing ? 'revoking' : 'initial' });
  const { status } = state;
  const isError = status === 'read-error' || status === 'revoke-error';
  const isPending = status === 'revoking' || status === 'checking' || status === 'checking-conflict';
  const anchorSettled = status !== 'initial' && !isPending;
  const action = actionFor(state);
  const heading = useRef<HTMLHeadingElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const read = useRef<AbortController | null>(null);
  const writing = useRef(Boolean(existing));
  const revokedRevision = useRef<string | null>(null);

  useLayoutEffect(() => {
    onLeaveRiskChange?.(isPending && action === 'revoke' ? generation : null);
  }, [action, generation, isPending, onLeaveRiskChange]);

  const refresh = useCallback(
    (reason?: 'conflict') => {
      read.current?.abort();
      const controller = new AbortController();
      read.current = controller;
      setState((previous) => {
        if (reason === 'conflict') {
          return { status: 'checking-conflict' };
        }

        if (previous.status === 'initial' || previous.status === 'missing') {
          return previous;
        }

        return { status: 'checking', action: actionFor(previous) };
      });
      void readChatConsent(subject, controller.signal)
        .then(
          ({ policyVersion, revision }) => {
            if (controller.signal.aborted) {
              return;
            }

            if (policyVersion !== null && revision === revokedRevision.current) {
              // An older read cannot make the just-revoked revision actionable again.
              setState({ status: 'revoke-error' });

              return;
            }

            if (revokedRevision.current !== null) {
              revokedRevision.current = null;

              if (operation.current?.generation === generation) {
                operation.current = null;
              }
            }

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
            if (controller.signal.aborted) {
              return;
            }

            setState({
              status: error instanceof ChatConsentError && error.status === 404 ? 'missing' : 'read-error',
            });
          },
        )
        .finally(() => {
          if (read.current === controller) {
            read.current = null;
          }
        });
    },
    [generation, operation, subject],
  );

  useLayoutEffect(() => {
    const unsubscribe = subscribeChatConsent((owner) => {
      if (owner === subject && !writing.current) {
        refresh();
      }
    });

    if (!writing.current) {
      refresh();
    }

    return () => {
      unsubscribe();
      read.current?.abort();

      if (!pendingRevocation) {
        operation.current?.controller.abort();
      }

      read.current = null;
    };
  }, [operation, pendingRevocation, subject, refresh]);

  useLayoutEffect(() => {
    if (!revocation) {
      return;
    }

    let active = true;
    void revocation.result.then((result) => {
      if (!active || revocation.controller.signal.aborted || operation.current !== revocation) {
        return;
      }

      writing.current = false;

      if (result === 'revoked') {
        revokedRevision.current = revocation.previousRevision;
        refresh();

        return;
      }

      operation.current = null;

      if (result === 'conflict') {
        refresh('conflict');
      } else {
        setState({ status: result === 'missing' ? 'missing' : 'revoke-error' });
      }
    });

    return () => {
      active = false;
    };
  }, [operation, refresh, revocation]);

  useLayoutEffect(() => handleConsentAnchor(location, anchorSettled, heading), [location, anchorSettled]);

  function activateAction() {
    if (disabled || read.current || writing.current) {
      return;
    }

    if (isError) {
      refresh();

      return;
    }

    if (state.status !== 'granted') {
      return;
    }

    const controller = new AbortController();
    const revision = state.revision;
    writing.current = true;
    setState({ status: 'revoking' });
    const result = saveChatConsent(subject, null, revision, controller.signal).then<
      RevocationResult,
      RevocationResult
    >(() => 'revoked', revocationFailure);
    const next = { generation, previousRevision: revision, controller, result };
    operation.current = next;
    setRevocation(next);
  }

  if (status === 'initial' || status === 'missing') {
    return null;
  }

  const statusClassName = isError
    ? 'demo-auth__error'
    : status === 'granted'
      ? 'sr-only'
      : 'demo-auth__disclosure-description';

  return (
    <section
      id={consentAnchorId}
      className="demo-auth__chat-consent"
      aria-labelledby="account-chat-consent-title"
    >
      <h3 id="account-chat-consent-title" className="sr-only focus:not-sr-only" ref={heading} tabIndex={-1}>
        Согласие на ИИ-чат
      </h3>
      <p role="status" className={statusClassName}>
        {messages[status]}
      </p>
      {action ? (
        <button
          ref={actionButton}
          type="button"
          data-click-key={action}
          className="demo-auth__submit demo-auth__submit--consent"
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
          {action === 'revoke' ? 'Отозвать согласие на ИИ-чат' : 'Проверить согласие'}
        </button>
      ) : null}
      {status === 'not-granted' ? (
        <div className="basis-full flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link className="demo-auth__text-link" to="/scans">
            Мои проверки
          </Link>
          <AgreementLink hash="chat" label="Условия чата" />
        </div>
      ) : null}
    </section>
  );
}
