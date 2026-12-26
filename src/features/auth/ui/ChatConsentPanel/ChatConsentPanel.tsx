import { useCallback, useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { consentAnchorId, handleConsentAnchor } from './consentAnchor';
import { useChatConsent, type ChatConsentOptions } from './useChatConsent';

export type { ChatConsentRevocation } from './useChatConsent';

export function ChatConsentPanel(props: ChatConsentOptions) {
  const session = useScanSession();

  if (!props.subject || session.subject !== props.subject) {
    return null;
  }

  return <ChatConsentScope key={session.generation} {...props} generation={session.generation} />;
}

function ChatConsentScope(props: ChatConsentOptions & { generation: number }) {
  const location = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const handOffFocus = useCallback(() => {
    // Transfer focus before removal only if the action still owns it.
    const button = actionButton.current;

    if (button && button.ownerDocument.activeElement === button) {
      heading.current?.focus({ preventScroll: true });
    }
  }, []);
  const { view, activate } = useChatConsent(props, handOffFocus);
  const { status, action, message, pending, settled } = view;
  useLayoutEffect(() => handleConsentAnchor(location, settled, heading), [location, settled]);

  if (message === null) {
    return null;
  }

  const statusClassName = view.error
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
        {message}
      </p>
      {action ? (
        <button
          ref={actionButton}
          type="button"
          data-click-key={action}
          className="demo-auth__submit demo-auth__submit--consent"
          disabled={props.disabled}
          aria-disabled={pending || undefined}
          onClick={activate}
          onKeyDown={(event) => {
            // A held activation key must not trigger the action that the check returns.
            if ((event.key === 'Enter' || event.key === ' ') && (pending || event.repeat)) {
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
