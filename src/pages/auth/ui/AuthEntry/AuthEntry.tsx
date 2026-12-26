import { ArrowRight, Check, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EMAIL_HINT } from '@/shared/api/auth/accountSecurity';
import { Button } from '@/shared/ui/actions/Button';
import { EmailField } from '@/shared/ui/fields/EmailField';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import type { CredentialForm } from '../../useCredentialForm';
import type { EntryLinks } from '../../useEntryNavigation';
import { PasswordLengthFeedback } from '../PasswordLengthFeedback/PasswordLengthFeedback';

type Fields = CredentialForm['fields'];
type Props = {
  mode: 'login' | 'register';
  fields: Fields;
  busy: boolean;
  error?: string;
  continueScan: boolean;
  sessionNotice: unknown;
  authState: { returnTo: string };
  links: EntryLinks;
  onSubmit: () => void;
};

function EntryEmail({ email }: Pick<Fields, 'email'>) {
  return (
    <div className="demo-auth__field">
      <EmailField
        id="demo-auth-email"
        label="Email"
        ref={email.ref}
        name="email"
        spellCheck={false}
        aria-invalid={email.invalid || undefined}
        aria-describedby={email.invalid ? 'auth-email-error' : undefined}
        value={email.value}
        onBlur={email.onBlur}
        disabled={email.disabled}
        readOnly={email.readOnly}
        onChange={email.onChange}
      />
      {email.invalid ? (
        <p id="auth-email-error" role="alert" className="demo-auth__password-error">
          {EMAIL_HINT}
        </p>
      ) : email.value ? (
        <p
          className="demo-auth__password-error auth-entry__email-space"
          data-address-invalid={email.invalidAddress || undefined}
          aria-hidden="true"
        >
          {EMAIL_HINT}
        </p>
      ) : null}
    </div>
  );
}

function PasswordGuide({ guidance }: { guidance: NonNullable<Fields['password']['guidance']> }) {
  return (
    <div id="auth-password-guide" className="demo-auth__password-guide">
      <div className="demo-auth__password-guide-head">
        <p>Рекомендации для надёжности</p>
        <p role="status" className="demo-auth__password-strength-label" data-tone={guidance.tone}>
          {guidance.label}
        </p>
      </div>
      <div className="demo-auth__password-strength" data-strength={guidance.score} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <ul aria-label="Рекомендации для надёжного пароля">
        {guidance.rules.map((rule) => (
          <li key={rule.id} data-met={rule.met || undefined}>
            <span aria-hidden="true">{rule.met ? '✓' : '○'}</span>
            <span className="sr-only">{rule.met ? 'Выполнено: ' : 'Не выполнено: '}</span> {rule.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryPassword({ password, busy, mode }: Pick<Fields, 'password'> & Pick<Props, 'busy' | 'mode'>) {
  return (
    <div className="demo-auth__field">
      <label htmlFor="demo-auth-password">Пароль</label>
      <div className="demo-auth__password-control">
        <input
          id="demo-auth-password"
          ref={password.ref}
          name="password"
          type={password.visible ? 'text' : 'password'}
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          aria-describedby={password.description}
          aria-invalid={Boolean(password.error) || undefined}
          required
          value={password.value}
          disabled={password.disabled}
          readOnly={password.readOnly}
          onBlur={password.onBlur}
          onChange={password.onChange}
        />
        <button
          type="button"
          className="demo-auth__password-toggle"
          aria-label={password.visible ? 'Скрыть пароль' : 'Показать пароль'}
          aria-pressed={password.visible}
          aria-controls="demo-auth-password"
          disabled={busy && !password.visible}
          onMouseDown={(event) => event.preventDefault()}
          onClick={password.toggleVisibility}
        >
          {password.visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>
      </div>
      <PasswordLengthFeedback id="auth-password" invalid={password.invalidLength} error={password.error} />
      {password.guidance ? <PasswordGuide guidance={password.guidance} /> : null}
    </div>
  );
}

function RegistrationAgreement({
  agreement,
  busy,
  onNavigate,
}: Pick<Fields, 'agreement'> & { busy: boolean; onNavigate: () => void }) {
  return (
    <div className="demo-auth__field demo-auth__agreement">
      <div className="demo-auth__agreement-row">
        <input
          id="demo-auth-agreement"
          ref={agreement.ref}
          name="agreement"
          aria-labelledby="agreement-label"
          type="checkbox"
          checked={agreement.accepted}
          disabled={busy}
          aria-invalid={agreement.error || undefined}
          aria-describedby={agreement.error ? 'auth-agreement-error' : undefined}
          onChange={agreement.onChange}
        />
        <span id="agreement-label" className="demo-auth__agreement-link">
          <label htmlFor="demo-auth-agreement">Принимаю</label>{' '}
          <AgreementLink label="пользовательское соглашение" onNavigate={onNavigate} />
        </span>
      </div>
      {agreement.error ? (
        <p id="auth-agreement-error" role="alert" className="demo-auth__error">
          Примите пользовательское соглашение, чтобы создать аккаунт.
        </p>
      ) : null}
    </div>
  );
}

function EntryNavigation({ mode, links, authState }: Pick<Props, 'mode' | 'links' | 'authState'>) {
  const registering = mode === 'register';

  return (
    <div className="demo-auth__entry-links">
      {!registering ? (
        <div className="demo-auth__entry-secondary">
          <Link
            className="demo-auth__text-link demo-auth__reset-note"
            to="/forgot-password"
            state={authState}
            onClick={links.toRecovery}
          >
            Забыли пароль?
          </Link>
          <p className="demo-auth__agreement-link">
            <AgreementLink label="Пользовательское соглашение" />
          </p>
        </div>
      ) : null}
      <p className="demo-auth__switch">
        <Link to={registering ? '/login' : '/register'} state={authState} onClick={links.switchMode}>
          {registering ? 'Войти' : 'Зарегистрироваться'}
        </Link>
      </p>
      <Link className="demo-auth__demo-link" to="/demo/scans">
        Посмотреть пример без входа <ArrowRight size={17} aria-hidden="true" />
      </Link>
    </div>
  );
}

export function AuthEntry({
  mode,
  fields,
  busy,
  error,
  continueScan,
  sessionNotice,
  authState,
  links,
  onSubmit,
}: Props) {
  const registering = mode === 'register';

  return (
    <div className="demo-auth__grid auth-entry">
      <div className="auth-entry__visual" aria-hidden="true">
        <span className="auth-entry__art" />
        <span className="auth-entry__mark auth-entry__mark--origin">SCAN</span>
        <span className="auth-entry__mark auth-entry__mark--axis">LAYER</span>
      </div>
      <section
        className="demo-auth__panel demo-auth__credentials auth-entry__panel"
        data-entry={mode}
        aria-labelledby="auth-title"
      >
        <h1 id="auth-title">{registering ? 'Создать аккаунт' : 'Вход'}</h1>
        {continueScan ? (
          <p role="status" className="demo-auth__continuation">
            {registering
              ? 'Для сканирования образов нужен аккаунт.'
              : 'Для сканирования образов войдите в аккаунт.'}
          </p>
        ) : null}
        {mode === 'login' && typeof sessionNotice === 'string' ? (
          <p role="status" className="demo-auth__success">
            <Check size={18} aria-hidden="true" /> {sessionNotice}
          </p>
        ) : null}
        <p aria-live="polite" className={registering && busy ? 'demo-auth__hint' : 'sr-only'}>
          {busy && !error ? (registering ? 'Создаём аккаунт…' : 'Входим в аккаунт…') : ''}
        </p>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
          aria-busy={busy}
        >
          <EntryEmail email={fields.email} />
          <EntryPassword mode={mode} password={fields.password} busy={busy} />
          {registering ? (
            <RegistrationAgreement
              agreement={fields.agreement}
              busy={busy}
              onNavigate={links.preserveRegisterDraft}
            />
          ) : null}
          <Button
            ref={fields.submit.ref}
            variant="account-primary"
            type="submit"
            disabled={fields.submit.disabled}
            aria-disabled={fields.submit.ariaDisabled}
          >
            <LockKeyhole size={18} aria-hidden="true" /> {registering ? 'Создать аккаунт' : 'Войти'}
          </Button>
        </form>
        <EntryNavigation mode={mode} links={links} authState={authState} />
      </section>
    </div>
  );
}
