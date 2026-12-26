import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePasswordResetReadiness } from '@/features/auth/model/usePasswordResetReadiness';
import {
  AuthSecurityError,
  confirmPasswordReset,
  EMAIL_HINT,
  normalizeAuthEmail,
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
import { isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';
import { bindGuestEmail, guestEmail, rememberGuestEmail, updateLinkedEmail } from './guestEmail';
import { useRateLimitWait, type RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { passwordLength } from './passwordGuidance';
import { PasswordLengthFeedback } from './ui/PasswordLengthFeedback/PasswordLengthFeedback';
import { PasswordChangeDialog } from './ui/PasswordChangeDialog/PasswordChangeDialog';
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
  const [email, setEmail] = useState(() =>
    mode === 'request' ? guestEmail(client, 'recovery', location.key) : '',
  );
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [passwordBlurred, setPasswordBlurred] = useState(false);
  const [confirmForm, setConfirmForm] = useState<HTMLFormElement | null>(null);
  const [finished, setFinished] = useState(false);
  const [rateLimit, setRateLimit] = useState<RateLimitWait | null>(null);
  const rateLimitWait = useRateLimitWait(rateLimit, busy);
  useLayoutEffect(() => {
    if (mode === 'request') {
      bindGuestEmail(client, 'recovery', location.key);
    }
  }, [client, location.key, mode]);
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
    setConfirmForm(null);
    setConfirmation('');
    setError('');
    setFieldError(null);
    setPasswordBlurred(false);
    setFinished(false);
    setRateLimit(null);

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
  // Availability is a status with a manual check action, never a false send error before submission.
  let availabilityIssue: string | null = null;

  if (showAvailability && !checkingAvailability) {
    if (readiness.isError) {
      availabilityIssue = 'Не удалось проверить доступность восстановления.';
    } else if (readiness.data?.available === false) {
      availabilityIssue =
        readiness.data.reason === 'AUTH_UNAVAILABLE'
          ? 'Сервис аккаунтов временно недоступен.'
          : 'Отправка писем для восстановления недоступна.';
    }
  }

  const showAvailabilityBlock = showAvailability && Boolean(checkingAvailability || availabilityIssue);
  useErrorToast(error && !rateLimit ? error : null);
  useLayoutEffect(() => {
    if (!fieldError) {
      return;
    }

    const field = fieldError.field === 'confirmation' ? confirmationField : firstField;
    field.current?.focus();
  }, [fieldError]);

  useLayoutEffect(() => {
    const trigger = submitFocus.current;

    if (!trigger) {
      return;
    }

    if (!busy) {
      submitFocus.current = null;

      // Only hand off when the control has gone away or become unavailable, and focus has not moved.
      if (document.activeElement !== trigger && document.activeElement !== document.body) {
        return;
      }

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
      if (event.target !== trigger) {
        release();
      }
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

  const length = passwordLength(password);

  function clearResetCredentials() {
    secret.current = '';
    setHasToken(false);
    setPassword('');
    setConfirmation('');
  }

  function validateAndConfirm(form: HTMLFormElement, confirmed: boolean) {
    if (mode === 'request' && (firstField.current?.validity.typeMismatch || !normalizeAuthEmail(email))) {
      showFieldError('email', EMAIL_HINT);

      return false;
    }

    if (mode === 'confirm') {
      if (!secret.current) {
        return false;
      }

      if (length.error) {
        showFieldError('password', length.error);

        return false;
      }

      if (password !== confirmation) {
        showFieldError('confirmation', 'Пароль и его повтор не совпадают.');

        return false;
      }

      if (!confirmed) {
        setConfirmForm(form);

        return false;
      }
    }

    return true;
  }

  async function submit(form: HTMLFormElement, confirmed = false) {
    if (!ready || operation.current || !mounted.current || finished) {
      return;
    }

    if (rateLimit && rateLimit.retryAt > Date.now()) {
      rateLimitWait.showWaitToast();

      return;
    }

    if (rateLimit) {
      setRateLimit(null);
    }

    if (!validateAndConfirm(form, confirmed)) {
      return;
    }

    const token = Symbol();
    operation.current = token;
    const current = () => mounted.current && operation.current === token;
    const initial = scanSession();
    const active = document.activeElement;
    submitFocus.current = confirmed
      ? form.querySelector<HTMLButtonElement>('button[type="submit"]')
      : active instanceof HTMLElement && form.contains(active)
        ? active
        : null;
    setBusy(true);
    setError('');
    setFieldError(null);
    let completed = false;
    try {
      if (mode === 'request') {
        await requestPasswordReset(email);

        if (current()) {
          setFinished(true);
        }

        return;
      }

      await confirmPasswordReset(secret.current, password);
      completed = true;

      if (current()) {
        setFinished(true);
        clearResetCredentials();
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
      const code = reason instanceof AuthSecurityError ? reason.code : 'UNKNOWN';

      if (current() && !completed) {
        if (code === 'INVALID_RESET_TOKEN') {
          clearResetCredentials();
        }

        const message = securityErrorMessage(reason);

        if (code !== 'RATE_LIMITED') {
          setError(mode === 'confirm' && code !== 'UNKNOWN' ? `Пароль не сохранён. ${message}` : message);
        }

        if (reason instanceof AuthSecurityError && reason.code === 'RATE_LIMITED') {
          const now = Date.now();
          setRateLimit(
            reason.retryAt !== null
              ? { retryAt: Math.max(now, reason.retryAt), deadlineKnown: true }
              : { retryAt: now + 60_000, deadlineKnown: false },
          );
        }
      }

      if (!completed) {
        // These are independent read-only checks; render the submission outcome while they run.
        await Promise.allSettled([
          mode === 'confirm' && shouldRecheckSession(reason) ? revalidateBrowserSession(client) : undefined,
          current() && code === 'PASSWORD_RESET_UNAVAILABLE'
            ? readiness.refetch({ cancelRefetch: false })
            : undefined,
        ]);
      }
    } finally {
      if (current()) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  const invalidEmail = ready && fieldError?.field === 'email';
  const passwordError = passwordBlurred || fieldError?.field === 'password' ? length.error : '';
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
          {showAvailabilityBlock ? (
            <div id="recovery-availability" className="demo-auth__availability">
              {availabilityIssue ? (
                <p role="status">{availabilityIssue}</p>
              ) : (
                <p role="status" className="demo-auth__hint">
                  Проверяем восстановление…
                </p>
              )}
              <Button
                type="button"
                variant="account-secondary"
                className="demo-auth__availability-check"
                aria-disabled={checkingAvailability || busy || undefined}
                onClick={() => {
                  if (!checkingAvailability && !busy) {
                    void readiness.refetch({ cancelRefetch: false });
                  }
                }}
              >
                Проверить доступность
              </Button>
            </div>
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
            {busy && !error
              ? mode === 'request'
                ? 'Запрашиваем восстановление…'
                : 'Сохраняем новый пароль…'
              : ''}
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
                      onChange={(event) => {
                        const { value, validity } = event.currentTarget;
                        setEmail(value);
                        updateLinkedEmail(client, 'recovery', location.key, value);

                        if (invalidEmail && !validity.typeMismatch && normalizeAuthEmail(value)) {
                          setFieldError(null);
                        }
                      }}
                    />
                    {invalidEmail ? (
                      <p id="recovery-email-error" role="alert" className="demo-auth__error">
                        {fieldError.message}
                      </p>
                    ) : null}
                    {!availabilityIssue ? (
                      <p id="recovery-help" className="demo-auth__hint">
                        {EMAIL_ACCESS_HINT}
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
                      onBlur={() => {
                        if (password) {
                          setPasswordBlurred(true);
                        }
                      }}
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        setPassword(value);
                        setPasswordBlurred(false);

                        if (fieldError?.field === 'password' && validAuthPassword(value)) {
                          setFieldError(null);
                        }

                        if (invalidConfirmation && value === confirmation) {
                          setFieldError(null);
                        }
                      }}
                    />
                    <PasswordLengthFeedback
                      id="recovery-password"
                      invalid={Boolean(password && length.error)}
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
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        setConfirmation(value);

                        if (invalidConfirmation && value === password) {
                          setFieldError(null);
                        }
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
            </form>
          ) : null}
          {confirmForm && mode === 'confirm' && hasToken && !finished ? (
            <PasswordChangeDialog
              form={confirmForm}
              recovery
              onCancel={() => setConfirmForm(null)}
              onConfirm={() => void submit(confirmForm, true)}
            />
          ) : null}
          <p>
            <Link
              ref={signInLink}
              to="/login"
              state={{ returnTo }}
              onClick={(event) => {
                if (mode === 'request' && isSameTabLinkClick(event)) {
                  rememberGuestEmail(client, 'recovery', location.key, email, 'login');
                }
              }}
            >
              Вернуться ко входу
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
