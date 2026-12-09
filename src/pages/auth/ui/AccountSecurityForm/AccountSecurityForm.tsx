import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, KeyRound, MonitorSmartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PASSWORD_HINT, validAuthPassword } from '@/shared/api/auth/accountSecurity';
import { Button } from '@/shared/ui/actions/Button';
import { NewPasswordField } from '@/shared/ui/fields/NewPasswordField';

export type AccountSecurityDraft = {
  currentPassword: string;
  newPassword: string;
  confirmation: string;
};
export type AccountSecurityAction = 'change-password' | 'revoke-all';
type PasswordField = keyof AccountSecurityDraft;

function passwordError(field: PasswordField, draft: AccountSecurityDraft) {
  if (field === 'confirmation') {
    return draft.newPassword === draft.confirmation ? '' : 'Новый пароль и его повтор не совпадают.';
  }
  return validAuthPassword(draft[field]) ? '' : PASSWORD_HINT;
}

type Props = {
  draft: AccountSecurityDraft;
  disabled: boolean;
  error: string;
  pendingAction: AccountSecurityAction | 'logout' | null;
  openSection: AccountSecurityAction | null;
  onSectionChange: (section: AccountSecurityAction | null) => void;
  onSuspendFocus: (id: string) => void;
  onClearError: () => void;
  onChange: (draft: AccountSecurityDraft) => void;
  onSubmit: (action: AccountSecurityAction) => void;
};

export function AccountSecurityForm({
  draft,
  disabled,
  error,
  pendingAction,
  openSection,
  onSectionChange,
  onSuspendFocus,
  onClearError,
  onChange,
  onSubmit,
}: Props) {
  const [confirmedAction, setConfirmedAction] = useState<AccountSecurityAction | null>(null);
  const [fieldError, setFieldError] = useState<{
    action: AccountSecurityAction;
    field: PasswordField;
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = root.current;
    return () => {
      // Capture before the private gate removes the focused control, never its value.
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.id && element?.contains(focused)) {
        onSuspendFocus(focused.id);
      }
    };
  }, [onSuspendFocus]);

  function change(patch: Partial<AccountSecurityDraft>) {
    setConfirmedAction(null);
    const edited = { ...draft, ...patch };
    if (fieldError && !passwordError(fieldError.field, edited)) setFieldError(null);
    onChange(edited);
  }

  function submit(event: FormEvent<HTMLFormElement>, action: AccountSecurityAction) {
    event.preventDefault();
    if (disabled || confirmedAction !== action) return;
    // Confirmation is for one attempt only, never an authorization to retry a mutation.
    setConfirmedAction(null);
    const fields: PasswordField[] =
      action === 'change-password' ? ['currentPassword', 'newPassword', 'confirmation'] : ['currentPassword'];
    const field = fields.find((candidate) => passwordError(candidate, draft));
    if (field) {
      onClearError();
      setFieldError({ action, field });
      const input = event.currentTarget.elements.namedItem(field);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }
    setFieldError(null);
    onSubmit(action);
  }

  function errorId(action: AccountSecurityAction, field: PasswordField) {
    if (fieldError?.action === action && fieldError.field === field)
      return `account-${action}-${field}-error`;
    return undefined;
  }

  const currentError = errorId('change-password', 'currentPassword');
  const newError = errorId('change-password', 'newPassword');
  const confirmationError = errorId('change-password', 'confirmation');
  const revokeError = errorId('revoke-all', 'currentPassword');

  return (
    <div className="demo-auth__security" ref={root}>
      <details className="demo-auth__security-section" open={openSection === 'change-password'}>
        <summary
          id="account-password-section"
          className="demo-auth__disclosure"
          onClick={(event) => {
            event.preventDefault();
            onSectionChange(openSection === 'change-password' ? null : 'change-password');
          }}
        >
          <KeyRound size={20} aria-hidden="true" />
          <span className="demo-auth__disclosure-title">Сменить пароль</span>
          <ChevronDown className="demo-auth__chevron" size={20} aria-hidden="true" />
        </summary>
        <form
          className="demo-auth__security-form"
          onSubmit={(event) => submit(event, 'change-password')}
          aria-label="Смена пароля"
          aria-busy={pendingAction === 'change-password'}
          aria-describedby="account-password-effect"
        >
          <p id="account-password-effect">
            После смены пароля все сеансы завершатся, в том числе в этом браузере. Для следующего входа
            используйте новый пароль.
          </p>
          <fieldset disabled={disabled && pendingAction !== 'change-password'}>
            <legend className="sr-only">Текущий и новый пароль</legend>
            <label htmlFor="account-current-password">Текущий пароль</label>
            <input
              id="account-current-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              maxLength={128}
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
              aria-invalid={Boolean(newError) || undefined}
              aria-describedby={newError ?? 'account-password-hint'}
              value={draft.newPassword}
              onChange={(event) => change({ newPassword: event.target.value })}
            />
            {newError ? (
              <PasswordError id={newError} message={PASSWORD_HINT} />
            ) : (
              <p id="account-password-hint" className="demo-auth__hint">
                {PASSWORD_HINT}
              </p>
            )}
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
            <label className="demo-auth__confirmation">
              <input
                id="account-change-confirmation"
                name="confirmChangePassword"
                type="checkbox"
                disabled={disabled}
                required
                checked={confirmedAction === 'change-password'}
                onChange={(event) => setConfirmedAction(event.target.checked ? 'change-password' : null)}
              />
              <span>Подтверждаю смену пароля и выход на всех устройствах, включая это.</span>
            </label>
            {openSection === 'change-password' && error ? (
              <p role="alert" className="demo-auth__error">
                {error}
              </p>
            ) : null}
            <Button
              id="account-change-submit"
              variant="account-secondary"
              type="submit"
              aria-disabled={disabled || undefined}
            >
              {pendingAction === 'change-password' ? 'Меняем пароль…' : 'Сменить пароль и выйти везде'}
            </Button>
          </fieldset>
        </form>
      </details>
      <details className="demo-auth__security-section" open={openSection === 'revoke-all'}>
        <summary
          id="account-revoke-section"
          className="demo-auth__disclosure"
          onClick={(event) => {
            event.preventDefault();
            onSectionChange(openSection === 'revoke-all' ? null : 'revoke-all');
          }}
        >
          <MonitorSmartphone size={20} aria-hidden="true" />
          <span className="demo-auth__disclosure-title">Выйти со всех устройств</span>
          <ChevronDown className="demo-auth__chevron" size={20} aria-hidden="true" />
        </summary>
        <form
          className="demo-auth__security-form"
          onSubmit={(event) => submit(event, 'revoke-all')}
          aria-label="Выход со всех устройств"
          aria-busy={pendingAction === 'revoke-all'}
          aria-describedby="account-revoke-effect"
        >
          <p id="account-revoke-effect">
            Используйте, если входили на чужом устройстве. Пароль не изменится, но везде потребуется войти
            заново. Уже выполненные действия не отменяются.
          </p>
          <fieldset disabled={disabled && pendingAction !== 'revoke-all'}>
            <legend className="sr-only">Подтверждение выхода со всех устройств</legend>
            <label htmlFor="account-revoke-password">Текущий пароль для выхода</label>
            <input
              id="account-revoke-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              maxLength={128}
              readOnly={disabled}
              aria-invalid={Boolean(revokeError) || undefined}
              aria-describedby={revokeError}
              value={draft.currentPassword}
              onChange={(event) => change({ currentPassword: event.target.value })}
            />
            {revokeError ? (
              <PasswordError id={revokeError} message={passwordError('currentPassword', draft)} />
            ) : null}
            <label className="demo-auth__confirmation">
              <input
                id="account-revoke-confirmation"
                name="confirmRevokeSessions"
                type="checkbox"
                disabled={disabled}
                required
                checked={confirmedAction === 'revoke-all'}
                onChange={(event) => setConfirmedAction(event.target.checked ? 'revoke-all' : null)}
              />
              <span>Подтверждаю выход на всех устройствах, включая это.</span>
            </label>
            {openSection === 'revoke-all' && error ? (
              <p role="alert" className="demo-auth__error">
                {error}
              </p>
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
    <p id={id} role="alert" className="demo-auth__error">
      {message}
    </p>
  );
}
