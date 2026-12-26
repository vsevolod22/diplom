import { ChevronDown, KeyRound, MonitorSmartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PasswordChangeDialog } from '../PasswordChangeDialog/PasswordChangeDialog';
import { Button } from '@/shared/ui/actions/Button';
import { NewPasswordField } from '@/shared/ui/fields/NewPasswordField';
import { PasswordLengthFeedback } from '../PasswordLengthFeedback/PasswordLengthFeedback';
import { useSecurityForm, type SecurityFormProps } from './useSecurityForm';

export type { AccountSecurityAction, AccountSecurityDraft } from './securityValidation';

type Form = ReturnType<typeof useSecurityForm>;
type Section = Form['password'] | Form['revoke'];

const sections = {
  'change-password': {
    icon: KeyRound,
    summaryId: 'account-password-section',
    title: 'Сменить пароль',
    progress: 'Меняем пароль…',
    formLabel: 'Смена пароля',
    legend: 'Текущий и новый пароль',
    currentId: 'account-current-password',
    currentLabel: 'Текущий пароль',
    submitId: 'account-change-submit',
    variant: 'account-secondary',
  },
  'revoke-all': {
    icon: MonitorSmartphone,
    summaryId: 'account-revoke-section',
    title: 'Выйти со всех устройств',
    progress: 'Завершаем сеансы…',
    formLabel: 'Выход со всех устройств',
    legend: 'Подтверждение выхода со всех устройств',
    currentId: 'account-revoke-password',
    currentLabel: 'Текущий пароль для выхода',
    submitId: 'account-revoke-submit',
    variant: 'account-danger',
  },
} as const;

function PasswordError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="demo-auth__password-error">
      {message}
    </p>
  );
}

function PasswordFields({ newPassword, confirmation, disabled }: Form['password']) {
  return (
    <>
      <NewPasswordField
        id="account-new-password"
        label="Новый пароль"
        name="newPassword"
        readOnly={disabled}
        aria-invalid={Boolean(newPassword.error) || undefined}
        aria-describedby={newPassword.error ? 'account-new-password-error' : undefined}
        value={newPassword.value}
        onBlur={newPassword.blur}
        onChange={(event) => newPassword.change(event.target.value)}
      />
      <PasswordLengthFeedback
        id="account-new-password"
        invalid={newPassword.invalid}
        error={newPassword.error}
      />
      <NewPasswordField
        id="account-confirm-password"
        label="Повторите новый пароль"
        name="confirmation"
        readOnly={disabled}
        aria-invalid={Boolean(confirmation.error) || undefined}
        aria-describedby={confirmation.error?.id}
        value={confirmation.value}
        onChange={(event) => confirmation.change(event.target.value)}
      />
      {confirmation.error ? <PasswordError {...confirmation.error} /> : null}
    </>
  );
}

function RevokeConfirmation({ disabled, confirmed, missingConfirmation, confirm }: Form['revoke']) {
  return (
    <>
      <label className="demo-auth__confirmation">
        <input
          id="account-revoke-confirmation"
          name="confirmRevokeSessions"
          type="checkbox"
          disabled={disabled}
          required
          aria-invalid={missingConfirmation || undefined}
          aria-describedby={missingConfirmation ? 'account-revoke-confirmation-error' : undefined}
          checked={confirmed}
          onChange={(event) => confirm(event.target.checked)}
        />
        <span>Подтверждаю выход со всех устройств</span>
      </label>
      {missingConfirmation ? (
        <PasswordError
          id="account-revoke-confirmation-error"
          message="Подтвердите выход со всех устройств."
        />
      ) : null}
    </>
  );
}

function SecuritySection({ section }: { section: Section }) {
  const { open, pending, disabled, current } = section;
  const revoke = section.action === 'revoke-all';
  const labels = sections[section.action];
  const Icon = labels.icon;

  return (
    <details className="demo-auth__security-section" open={open}>
      <summary id={labels.summaryId} className="demo-auth__disclosure" onClick={section.onToggle}>
        <Icon size={20} aria-hidden="true" />
        <span className="demo-auth__disclosure-title">
          {labels.title}
          {pending && !open ? (
            <span className="demo-auth__disclosure-description">{labels.progress}</span>
          ) : null}
        </span>
        <ChevronDown className="demo-auth__chevron" size={20} aria-hidden="true" />
      </summary>
      <form
        ref={revoke ? undefined : section.formRef}
        noValidate
        className="demo-auth__security-form"
        onSubmit={section.onSubmit}
        aria-label={labels.formLabel}
        aria-busy={pending}
        aria-describedby={revoke ? 'account-revoke-effect' : undefined}
      >
        <fieldset disabled={disabled && !pending}>
          <legend className="sr-only">{labels.legend}</legend>
          <label htmlFor={labels.currentId}>{labels.currentLabel}</label>
          <input
            id={labels.currentId}
            name={current.name}
            type="password"
            autoComplete="current-password"
            required
            readOnly={disabled}
            aria-invalid={Boolean(current.error) || undefined}
            aria-describedby={current.error?.id}
            value={current.value}
            onChange={(event) => current.change(event.target.value)}
          />
          {current.error ? <PasswordError {...current.error} /> : null}
          {revoke ? <RevokeConfirmation {...section} /> : <PasswordFields {...section} />}
          <Button
            id={labels.submitId}
            variant={labels.variant}
            type="submit"
            aria-disabled={disabled || undefined}
          >
            {pending ? labels.progress : labels.title}
          </Button>
        </fieldset>
        {revoke ? (
          <details className="demo-auth__action-help">
            <summary id="account-revoke-help">Что произойдёт</summary>
            <p id="account-revoke-effect">
              Потребуется войти заново на всех устройствах, включая это. Пароль не изменится.
            </p>
          </details>
        ) : null}
      </form>
      {!revoke && section.dialog ? <PasswordChangeDialog {...section.dialog} /> : null}
    </details>
  );
}

export function AccountSecurityForm(props: SecurityFormProps) {
  const { root, password, revoke } = useSecurityForm(props);

  return (
    <div className="demo-auth__security" ref={root}>
      <SecuritySection section={password} />
      <SecuritySection section={revoke} />
      <p className="demo-auth__recovery-note">
        <Link to="/forgot-password">Восстановить пароль</Link>
      </p>
    </div>
  );
}
