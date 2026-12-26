import { EmailField } from '@/shared/ui/fields/EmailField';
import { NewPasswordField } from '@/shared/ui/fields/NewPasswordField';
import { Button } from '@/shared/ui/actions/Button';
import { PasswordLengthFeedback } from '../../ui/PasswordLengthFeedback/PasswordLengthFeedback';
import type { PasswordResetFields, PasswordResetMode } from '../usePasswordResetDraft';

export function PasswordResetForm({
  mode,
  fields,
  busy,
  ready,
  availabilityIssue,
  emailHint,
  submit,
}: {
  mode: PasswordResetMode;
  fields: PasswordResetFields;
  busy: boolean;
  ready: boolean;
  availabilityIssue: string | null;
  emailHint: string;
  submit: (form: HTMLFormElement) => Promise<void>;
}) {
  const { firstField, confirmationField, fieldError, email, password, confirmation, passwordError } = fields;
  const invalidEmail = ready && fieldError?.field === 'email';
  const invalidConfirmation = ready && fieldError?.field === 'confirmation';

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
      aria-busy={busy}
    >
      <fieldset disabled={!ready}>
        <legend className="sr-only">
          {mode === 'request' ? 'Email для восстановления' : 'Новый пароль'}
        </legend>
        {mode === 'request' ? (
          <>
            <EmailField
              ref={firstField}
              id="recovery-email"
              label="Email аккаунта"
              name="email"
              spellCheck={false}
              readOnly={busy}
              aria-invalid={invalidEmail || undefined}
              aria-describedby={
                invalidEmail
                  ? 'recovery-email-error'
                  : availabilityIssue
                    ? 'recovery-availability'
                    : 'recovery-help'
              }
              value={email}
              onChange={(event) => fields.changeEmail(event.currentTarget, ready)}
            />
            {invalidEmail ? (
              <p id="recovery-email-error" role="alert" className="demo-auth__error">
                {fieldError.message}
              </p>
            ) : null}
            {!availabilityIssue ? (
              <p id="recovery-help" className="demo-auth__hint">
                {emailHint}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <NewPasswordField
              ref={firstField}
              id="recovery-password"
              label="Новый пароль"
              name="newPassword"
              readOnly={busy}
              aria-invalid={Boolean(passwordError) || undefined}
              aria-describedby={passwordError ? 'recovery-password-error' : undefined}
              value={password}
              onBlur={fields.blurPassword}
              onChange={(event) => fields.changePassword(event.currentTarget.value, ready)}
            />
            <PasswordLengthFeedback
              id="recovery-password"
              invalid={fields.invalidPassword}
              error={passwordError}
            />
            <NewPasswordField
              ref={confirmationField}
              id="recovery-confirmation"
              label="Повторите новый пароль"
              name="confirmation"
              readOnly={busy}
              aria-invalid={invalidConfirmation || undefined}
              aria-describedby={invalidConfirmation ? 'recovery-confirmation-error' : undefined}
              value={confirmation}
              onChange={(event) => fields.changeConfirmation(event.currentTarget.value, ready)}
            />
            {invalidConfirmation ? (
              <p id="recovery-confirmation-error" role="alert" className="demo-auth__error">
                {fieldError.message}
              </p>
            ) : null}
          </>
        )}
        <Button variant="account-primary" type="submit" aria-disabled={busy || undefined}>
          {mode === 'request' ? 'Запросить восстановление' : 'Сохранить новый пароль'}
        </Button>
      </fieldset>
    </form>
  );
}
