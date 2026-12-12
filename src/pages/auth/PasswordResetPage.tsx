import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePasswordResetReadiness } from '@/features/auth/model/usePasswordResetReadiness';
import {
  AuthSecurityError,
  confirmPasswordReset,
  EMAIL_HINT,
  normalizeAuthEmail,
  PASSWORD_HINT,
  requestPasswordReset,
  securityErrorMessage,
  shouldRecheckSession,
  validAuthPassword,
  validResetToken,
} from '@/shared/api/auth/accountSecurity';
import {
  invalidateConfirmedBrowserSession,
  revalidateBrowserSession,
} from '@/shared/api/auth/revalidateBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import { EmailField } from '@/shared/ui/fields/EmailField';
import { NewPasswordField } from '@/shared/ui/fields/NewPasswordField';
import { Button } from '@/shared/ui/actions/Button';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import './demo-auth.css';

type Mode = 'request' | 'confirm';
type FieldError = { field: 'email' | 'password' | 'confirmation'; message: string };

const EMAIL_ACCESS_HINT = 'Если нет доступа к почте аккаунта, сначала восстановите доступ к ней.';

// Eager route: strip the fragment before any lazy loading or readiness request.
export function PasswordResetPage({ mode }: { mode: Mode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = safeAuthReturnTo(location.state?.returnTo);
  const client = useQueryClient();
  const mounted = useRef(false);
  const operation = useRef<symbol | null>(null);
  const secret = useRef('');
  const scrubbing = useRef(false);
  const submitFocus = useRef<HTMLElement | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const confirmationField = useRef<HTMLInputElement>(null);
  const requestNewLink = useRef<HTMLAnchorElement>(null);
  const signInLink = useRef<HTMLAnchorElement>(null);
  const receipt = useRef<HTMLParagraphElement>(null);
  const [hasToken, setHasToken] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [finished, setFinished] = useState(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      operation.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (!location.hash && !location.search && scrubbing.current) {
      scrubbing.current = false;
      return;
    }
    // Neither query tokens nor extra fragment fields are accepted. Never echo the input.
    const candidate =
      mode === 'confirm' && !location.search && /^#token=[A-Za-z0-9_-]{43}$/.test(location.hash)
        ? location.hash.slice(7)
        : '';
    secret.current = validResetToken(candidate) ? candidate : '';
    setHasToken(Boolean(secret.current));
    operation.current = null;
    submitFocus.current = null;
    setBusy(false);
    setPassword('');
    setConfirmation('');
    setError('');
    setFieldError(null);
    setFinished(false);
    if (location.hash || location.search) {
      scrubbing.current = true;
      navigate(location.pathname, { replace: true, state: { returnTo } });
    }
  }, [location.hash, location.search, location.key, location.pathname, mode, navigate, returnTo]);

  const accepted = mode === 'request' && finished;
  const needsResetLink = mode === 'confirm' && !hasToken && !finished;
  const showAvailability = !finished && !needsResetLink;
  const readiness = usePasswordResetReadiness({ active: showAvailability, busy });
  const checkingAvailability = showAvailability && (readiness.isPending || readiness.isFetching);
  const ready = readiness.isSuccess && !readiness.isFetching && readiness.data.available;
  let availabilityError = '';
  if (showAvailability && !checkingAvailability) {
    if (readiness.isError) availabilityError = 'Не удалось проверить доступность восстановления.';
    else if (readiness.data?.available === false) {
      availabilityError =
        readiness.data.reason === 'AUTH_UNAVAILABLE'
          ? 'Сервис аккаунтов временно недоступен.'
          : 'Отправка писем для восстановления недоступна.';
      if (mode === 'request') availabilityError += ' Письмо не отправлено.';
    }
  }
  useErrorToast(error || (busy ? null : availabilityError));

  useLayoutEffect(() => {
    if (!fieldError) return;
    const field = fieldError.field === 'confirmation' ? confirmationField : firstField;
    field.current?.focus();
  }, [fieldError]);

  useLayoutEffect(() => {
    const trigger = submitFocus.current;
    if (!trigger) return;
    if (!busy) {
      submitFocus.current = null;
      // Only hand off when the control has gone away or become unavailable, and focus has not moved.
      if (document.activeElement !== trigger && document.activeElement !== document.body) return;
      const target = accepted
        ? receipt.current
        : needsResetLink
          ? requestNewLink.current
          : finished || !ready
            ? signInLink.current
            : null;
      target?.focus();
      return;
    }

    const release = () => {
      submitFocus.current = null;
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== trigger) release();
    };
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('pointerdown', release, true);
    window.addEventListener('blur', release);
    return () => {
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('pointerdown', release, true);
      window.removeEventListener('blur', release);
    };
  }, [accepted, busy, finished, needsResetLink, ready]);

  function showFieldError(field: FieldError['field'], message: string) {
    setError('');
    setFieldError({ field, message });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || operation.current || !mounted.current || finished) return;
    if (mode === 'request' && (firstField.current?.validity.typeMismatch || !normalizeAuthEmail(email))) {
      showFieldError('email', EMAIL_HINT);
      return;
    }
    if (mode === 'confirm') {
      if (!secret.current) return;
      if (!validAuthPassword(password)) {
        showFieldError('password', PASSWORD_HINT);
        return;
      }
      if (password !== confirmation) {
        showFieldError('confirmation', 'Пароль и его повтор не совпадают.');
        return;
      }
    }
    const token = Symbol();
    operation.current = token;
    const current = () => mounted.current && operation.current === token;
    const initial = scanSession();
    const active = document.activeElement;
    submitFocus.current =
      active instanceof HTMLElement && event.currentTarget.contains(active) ? active : null;
    setBusy(true);
    setError('');
    setFieldError(null);
    let completed = false;
    try {
      if (mode === 'request') {
        await requestPasswordReset(email);
        if (current()) setFinished(true);
        return;
      }
      await confirmPasswordReset(secret.current, password);
      completed = true;
      if (current()) {
        setFinished(true);
        secret.current = '';
        setHasToken(false);
        setPassword('');
        setConfirmation('');
      }
      const invalidated =
        current() && scanSession().generation === initial.generation
          ? await invalidateConfirmedBrowserSession(client)
          : false;
      if (current() && invalidated) {
        navigate('/login', {
          replace: true,
          state: {
            returnTo,
            sessionNotice:
              'Пароль изменён, прежние сессии этого аккаунта завершены. Войдите с новым паролем.',
          },
        });
      } else {
        await revalidateBrowserSession(client);
      }
    } catch (reason) {
      if (!completed && mode === 'confirm' && shouldRecheckSession(reason)) {
        try {
          await revalidateBrowserSession(client);
        } catch {
          // Keep the specific reset error.
        }
      }
      if (current() && !completed) {
        if (reason instanceof AuthSecurityError && reason.code === 'INVALID_RESET_TOKEN') {
          secret.current = '';
          setHasToken(false);
        }
        setError(securityErrorMessage(reason));
        if (reason instanceof AuthSecurityError && reason.code === 'PASSWORD_RESET_UNAVAILABLE') {
          // Recheck the read-only capability before another explicit submission.
          await readiness.refetch({ cancelRefetch: false });
        }
      }
    } finally {
      if (current()) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  const invalidEmail = ready && fieldError?.field === 'email';
  const invalidPassword = ready && fieldError?.field === 'password';
  const invalidConfirmation = ready && fieldError?.field === 'confirmation';

  return (
    <main className="demo-auth demo-auth--recovery">
      <div className="demo-auth__frame">
        <header className="demo-auth__header">
          <Link className="demo-auth__brand" to="/">
            OCI / VISION
          </Link>
          <ThemeToggle />
        </header>
        <section className="demo-auth__panel demo-auth__recovery" aria-labelledby="recovery-title">
          <h1 id="recovery-title">{mode === 'request' ? 'Восстановить доступ' : 'Задать новый пароль'}</h1>
          {checkingAvailability ? (
            <p role="status" className="demo-auth__hint">
              Проверяем восстановление…
            </p>
          ) : null}
          {needsResetLink ? (
            <>
              {!error ? <p>Откройте ссылку из письма.</p> : null}
              <p>
                <Link ref={requestNewLink} to="/forgot-password" state={{ returnTo }}>
                  Запросить новую ссылку
                </Link>
              </p>
              <p className="demo-auth__hint">{EMAIL_ACCESS_HINT}</p>
            </>
          ) : null}
          <p aria-live="polite" className="sr-only">
            {busy ? (mode === 'request' ? 'Запрашиваем восстановление…' : 'Сохраняем новый пароль…') : ''}
          </p>
          {accepted ? (
            <p ref={receipt} tabIndex={-1} role="status">
              Запрос принят. Проверьте входящие и папку «Спам».
            </p>
          ) : finished && !busy ? (
            <p role="status">Пароль изменён. Войдите с новым паролем.</p>
          ) : !needsResetLink && !finished ? (
            <form
              noValidate
              onSubmit={submit}
              aria-busy={busy}
              aria-describedby={mode === 'confirm' ? 'recovery-help' : undefined}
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
                      aria-describedby={invalidEmail ? 'recovery-email-error' : 'recovery-help'}
                      value={email}
                      onChange={(event) => {
                        const { value, validity } = event.currentTarget;
                        setEmail(value);
                        if (invalidEmail && !validity.typeMismatch && normalizeAuthEmail(value))
                          setFieldError(null);
                      }}
                    />
                    {invalidEmail ? (
                      <p id="recovery-email-error" role="alert" className="demo-auth__error">
                        {fieldError.message}
                      </p>
                    ) : null}
                    <p id="recovery-help" className="demo-auth__hint">
                      {EMAIL_ACCESS_HINT}
                    </p>
                  </>
                ) : (
                  <>
                    <NewPasswordField
                      ref={firstField}
                      id="recovery-password"
                      label="Новый пароль"
                      name="newPassword"
                      readOnly={busy}
                      aria-invalid={invalidPassword || undefined}
                      aria-describedby={
                        invalidPassword ? 'recovery-password-error' : 'recovery-password-hint'
                      }
                      value={password}
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        setPassword(value);
                        if (invalidPassword && validAuthPassword(value)) setFieldError(null);
                        if (invalidConfirmation && value === confirmation) setFieldError(null);
                      }}
                    />
                    {invalidPassword ? (
                      <p id="recovery-password-error" role="alert" className="demo-auth__error">
                        {fieldError.message}
                      </p>
                    ) : (
                      <p id="recovery-password-hint" className="demo-auth__hint">
                        {PASSWORD_HINT}
                      </p>
                    )}
                    <NewPasswordField
                      ref={confirmationField}
                      id="recovery-confirmation"
                      label="Повторите новый пароль"
                      name="confirmation"
                      readOnly={busy}
                      aria-invalid={invalidConfirmation || undefined}
                      aria-describedby={invalidConfirmation ? 'recovery-confirmation-error' : undefined}
                      value={confirmation}
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        setConfirmation(value);
                        if (invalidConfirmation && value === password) setFieldError(null);
                      }}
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
              {mode === 'confirm' ? (
                <details className="demo-auth__action-help">
                  <summary>Что произойдёт</summary>
                  <p id="recovery-help">
                    Все сеансы аккаунта завершатся. В этом браузере будет выполнен выход, даже если
                    открыт другой аккаунт.
                  </p>
                </details>
              ) : null}
            </form>
          ) : null}
          <p>
            <Link ref={signInLink} to="/login" state={{ returnTo }}>
              Вернуться ко входу
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
