import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, KeyRound, MonitorSmartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PasswordChangeDialog } from '../PasswordChangeDialog/PasswordChangeDialog';
import { useRateLimitWait, type RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { Button } from '@/shared/ui/actions/Button';
import { NewPasswordField } from '@/shared/ui/fields/NewPasswordField';
import { passwordLength } from '../../passwordGuidance';
import { PasswordLengthFeedback } from '../PasswordLengthFeedback/PasswordLengthFeedback';

export type AccountSecurityDraft = {
  currentPassword: string;
  revokePassword: string;
  newPassword: string;
  confirmation: string;
};
export type AccountSecurityAction = 'change-password' | 'revoke-all';
type PasswordField = keyof AccountSecurityDraft;

function passwordError(field: PasswordField, draft: AccountSecurityDraft) {
  if (field === 'confirmation') {
    return draft.newPassword === draft.confirmation ? '' : 'Новый пароль и его повтор не совпадают.';
  }

  return passwordLength(draft[field]).error;
}

type Props = {
  draft: AccountSecurityDraft;
  disabled: boolean;
  pendingAction: AccountSecurityAction | 'logout' | null;
  openSection: AccountSecurityAction | null;
  onSectionChange: (section: AccountSecurityAction | null) => void;
  onSuspendFocus: (focused: HTMLElement, scroll?: number) => void;
  onResumeFocus: (root: HTMLElement) => 'cancel' | 'confirm' | undefined;
  onClearError: () => void;
  rateLimit?: (RateLimitWait & { action: AccountSecurityAction }) | null;
  onChange: (draft: AccountSecurityDraft) => void;
  onSubmit: (action: AccountSecurityAction) => void;
};

export function AccountSecurityForm({
  draft,
  disabled,
  pendingAction,
  openSection,
  onSectionChange,
  onSuspendFocus,
  onResumeFocus,
  onClearError,
  rateLimit = null,
  onChange,
  onSubmit,
}: Props) {
  const changeRateLimit = rateLimit?.action === 'change-password' ? rateLimit : null;
  const revokeRateLimit = rateLimit?.action === 'revoke-all' ? rateLimit : null;
  const changeWait = useRateLimitWait(changeRateLimit);
  const revokeWait = useRateLimitWait(revokeRateLimit);
  const [revokeConfirmed, setRevokeConfirmed] = useState(false);
  const [missingConfirmation, setMissingConfirmation] = useState(false);
  const [confirmForm, setConfirmForm] = useState<HTMLFormElement | null>(null);
  const [resumeConfirm, setResumeConfirm] = useState(false);
  const [newPasswordBlurred, setNewPasswordBlurred] = useState(false);
  const [fieldError, setFieldError] = useState<{
    action: AccountSecurityAction;
    field: PasswordField;
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const passwordForm = useRef<HTMLFormElement>(null);
  const dialogScroll = useRef(0);
  const opened = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const summary = opened.current;
    opened.current = null;

    if (!summary || !openSection) {
      return;
    }

    const first = summary.nextElementSibling?.querySelector('input');

    if (
      summary.getBoundingClientRect().top < 0 ||
      (first && first.getBoundingClientRect().bottom > window.innerHeight)
    ) {
      summary.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    }
  }, [openSection]);
  useLayoutEffect(() => {
    const element = root.current;

    if (!element) {
      return;
    }

    const button = onResumeFocus(element);

    if (button && passwordForm.current) {
      dialogScroll.current = window.scrollY;
      setResumeConfirm(button === 'confirm');
      setConfirmForm(passwordForm.current);
    }

    return () => {
      const focused = document.activeElement;

      if (!(focused instanceof HTMLElement)) {
        return;
      }

      if (element.contains(focused)) {
        onSuspendFocus(focused);
      }
      // The overview above this form may have been removed already, collapsing the page.
      else if (focused.closest('.auth-password-dialog')) {
        onSuspendFocus(focused, dialogScroll.current);
      }
    };
  }, [onResumeFocus, onSuspendFocus]);

  function change(patch: Partial<AccountSecurityDraft>) {
    setRevokeConfirmed(false);
    setConfirmForm(null);
    const edited = { ...draft, ...patch };

    if (fieldError && !passwordError(fieldError.field, edited)) {
      setFieldError(null);
    }

    onChange(edited);
  }

  function submit(form: HTMLFormElement, action: AccountSecurityAction, confirmed = false) {
    if (disabled) {
      return;
    }

    const limit = action === 'change-password' ? changeRateLimit : revokeRateLimit;
    const wait = action === 'change-password' ? changeWait : revokeWait;

    if (limit && (wait.active || limit.retryAt > Date.now())) {
      wait.showWaitToast();

      return;
    }

    const fields: PasswordField[] =
      action === 'change-password' ? ['currentPassword', 'newPassword', 'confirmation'] : ['revokePassword'];
    const field = fields.find((candidate) => passwordError(candidate, draft));

    if (field) {
      if (action === 'revoke-all') {
        setRevokeConfirmed(false);
      }

      onClearError();
      setFieldError({ action, field });
      const input = form.elements.namedItem(field);

      if (input instanceof HTMLInputElement) {
        input.focus();
      }

      return;
    }

    if (action === 'revoke-all' && !revokeConfirmed) {
      setMissingConfirmation(true);
      form.querySelector<HTMLInputElement>('#account-revoke-confirmation')?.focus();

      return;
    }

    if (action === 'change-password' && !confirmed) {
      dialogScroll.current = window.scrollY;
      setResumeConfirm(false);
      setConfirmForm(form);

      return;
    }

    setRevokeConfirmed(false);
    setFieldError(null);
    onSubmit(action);
  }

  function errorId(action: AccountSecurityAction, field: PasswordField) {
    if (fieldError?.action === action && fieldError.field === field) {
      return `account-${action}-${field}-error`;
    }

    return undefined;
  }

  const currentError = errorId('change-password', 'currentPassword');
  const newPasswordLength = passwordLength(draft.newPassword);
  const newPasswordError =
    newPasswordBlurred || errorId('change-password', 'newPassword') ? newPasswordLength.error : '';
  const confirmationError = errorId('change-password', 'confirmation');
  const revokeError = errorId('revoke-all', 'revokePassword');

  return (
    <div className="demo-auth__security" ref={root}>
      <details className="demo-auth__security-section" open={openSection === 'change-password'}>
        <summary
          id="account-password-section"
          className="demo-auth__disclosure"
          onClick={(event) => {
            event.preventDefault();
            opened.current = event.currentTarget;
            onSectionChange(openSection === 'change-password' ? null : 'change-password');
          }}
        >
          <KeyRound size={20} aria-hidden="true" />
          <span className="demo-auth__disclosure-title">
            Сменить пароль
            {pendingAction === 'change-password' && openSection !== 'change-password' ? (
              <span className="demo-auth__disclosure-description">Меняем пароль…</span>
            ) : null}
          </span>
          <ChevronDown className="demo-auth__chevron" size={20} aria-hidden="true" />
        </summary>
        <form
          ref={passwordForm}
          noValidate
          className="demo-auth__security-form"
          onSubmit={(event) => {
            event.preventDefault();
            submit(event.currentTarget, 'change-password');
          }}
          aria-label="Смена пароля"
          aria-busy={pendingAction === 'change-password'}
        >
          <fieldset disabled={disabled && pendingAction !== 'change-password'}>
            <legend className="sr-only">Текущий и новый пароль</legend>
            <label htmlFor="account-current-password">Текущий пароль</label>
            <input
              id="account-current-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              readOnly={disabled}
              aria-invalid={Boolean(currentError) || undefined}
              aria-describedby={currentError}
              value={draft.currentPassword}
              onChange={(event) => change({ currentPassword: event.target.value })}
            />
            {currentError ? (
              <PasswordError id={currentError} message={passwordError('currentPassword', draft)} />
            ) : null}
            <NewPasswordField
              id="account-new-password"
              label="Новый пароль"
              name="newPassword"
              readOnly={disabled}
              aria-invalid={Boolean(newPasswordError) || undefined}
              aria-describedby={newPasswordError ? 'account-new-password-error' : undefined}
              value={draft.newPassword}
              onBlur={() => {
                if (draft.newPassword) {
                  setNewPasswordBlurred(true);
                }
              }}
              onChange={(event) => {
                setNewPasswordBlurred(false);
                change({ newPassword: event.target.value });
              }}
            />
            <PasswordLengthFeedback
              id="account-new-password"
              invalid={Boolean(draft.newPassword && newPasswordLength.error)}
              error={newPasswordError}
            />
            <NewPasswordField
              id="account-confirm-password"
              label="Повторите новый пароль"
              name="confirmation"
              readOnly={disabled}
              aria-invalid={Boolean(confirmationError) || undefined}
              aria-describedby={confirmationError}
              value={draft.confirmation}
              onChange={(event) => change({ confirmation: event.target.value })}
            />
            {confirmationError ? (
              <PasswordError id={confirmationError} message={passwordError('confirmation', draft)} />
            ) : null}
            <Button
              id="account-change-submit"
              variant="account-secondary"
              type="submit"
              aria-disabled={disabled || undefined}
            >
              {pendingAction === 'change-password' ? 'Меняем пароль…' : 'Сменить пароль'}
            </Button>
          </fieldset>
        </form>
        {confirmForm && openSection === 'change-password' && !disabled ? (
          <PasswordChangeDialog
            form={confirmForm}
            focusConfirm={resumeConfirm}
            onCancel={() => setConfirmForm(null)}
            onConfirm={() => submit(confirmForm, 'change-password', true)}
          />
        ) : null}
      </details>
      <details className="demo-auth__security-section" open={openSection === 'revoke-all'}>
        <summary
          id="account-revoke-section"
          className="demo-auth__disclosure"
          onClick={(event) => {
            event.preventDefault();
            opened.current = event.currentTarget;
            onSectionChange(openSection === 'revoke-all' ? null : 'revoke-all');
          }}
        >
          <MonitorSmartphone size={20} aria-hidden="true" />
          <span className="demo-auth__disclosure-title">
            Выйти со всех устройств
            {pendingAction === 'revoke-all' && openSection !== 'revoke-all' ? (
              <span className="demo-auth__disclosure-description">Завершаем сеансы…</span>
            ) : null}
          </span>
          <ChevronDown className="demo-auth__chevron" size={20} aria-hidden="true" />
        </summary>
        <form
          noValidate
          className="demo-auth__security-form"
          onSubmit={(event) => {
            event.preventDefault();
            submit(event.currentTarget, 'revoke-all');
          }}
          aria-label="Выход со всех устройств"
          aria-busy={pendingAction === 'revoke-all'}
          aria-describedby="account-revoke-effect"
        >
          <fieldset disabled={disabled && pendingAction !== 'revoke-all'}>
            <legend className="sr-only">Подтверждение выхода со всех устройств</legend>
            <label htmlFor="account-revoke-password">Текущий пароль для выхода</label>
            <input
              id="account-revoke-password"
              name="revokePassword"
              type="password"
              autoComplete="current-password"
              required
              readOnly={disabled}
              aria-invalid={Boolean(revokeError) || undefined}
              aria-describedby={revokeError}
              value={draft.revokePassword}
              onChange={(event) => change({ revokePassword: event.target.value })}
            />
            {revokeError ? (
              <PasswordError id={revokeError} message={passwordError('revokePassword', draft)} />
            ) : null}
            <label className="demo-auth__confirmation">
              <input
                id="account-revoke-confirmation"
                name="confirmRevokeSessions"
                type="checkbox"
                disabled={disabled}
                required
                aria-invalid={missingConfirmation || undefined}
                aria-describedby={missingConfirmation ? 'account-revoke-confirmation-error' : undefined}
                checked={revokeConfirmed}
                onChange={(event) => {
                  setMissingConfirmation(false);
                  setRevokeConfirmed(event.target.checked);
                }}
              />
              <span>Подтверждаю выход со всех устройств</span>
            </label>
            {missingConfirmation ? (
              <PasswordError
                id="account-revoke-confirmation-error"
                message="Подтвердите выход со всех устройств."
              />
            ) : null}
            <Button
              id="account-revoke-submit"
              variant="account-danger"
              type="submit"
              aria-disabled={disabled || undefined}
            >
              {pendingAction === 'revoke-all' ? 'Завершаем сеансы…' : 'Выйти со всех устройств'}
            </Button>
          </fieldset>
          <details className="demo-auth__action-help">
            <summary id="account-revoke-help">Что произойдёт</summary>
            <p id="account-revoke-effect">
              Потребуется войти заново на всех устройствах, включая это. Пароль не изменится.
            </p>
          </details>
        </form>
      </details>
      <p className="demo-auth__recovery-note">
        <Link to="/forgot-password">Восстановить пароль</Link>
      </p>
    </div>
  );
}

function PasswordError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="demo-auth__password-error">
      {message}
    </p>
  );
}
