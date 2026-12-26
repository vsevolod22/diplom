import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AuthSecurityError,
  confirmPasswordReset,
  requestPasswordReset,
  shouldRecheckSession,
  validResetToken,
} from '@/shared/api/auth/accountSecurity';
import {
  invalidateConfirmedBrowserSession,
  revalidateBrowserSession,
} from '@/shared/api/auth/revalidateBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';
import { bindGuestEmail, rememberGuestEmail } from './guestEmail';
import { useRateLimitWait, type RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { PasswordResetAvailability } from './passwordReset/PasswordResetAvailability/PasswordResetAvailability';
import { PasswordResetForm } from './passwordReset/PasswordResetForm/PasswordResetForm';
import { passwordResetFailure } from './passwordReset/passwordResetFailure';
import { usePasswordResetAvailability } from './passwordReset/usePasswordResetAvailability';
import { usePasswordResetDraft, type PasswordResetMode } from './passwordReset/usePasswordResetDraft';
import { usePasswordResetFocus } from './passwordReset/usePasswordResetFocus';
import { PasswordChangeDialog } from './ui/PasswordChangeDialog/PasswordChangeDialog';
import './demo-auth.css';

const EMAIL_ACCESS_HINT = 'Если нет доступа к почте аккаунта, сначала восстановите доступ к ней.';

// Eager route: strip the fragment before any lazy loading or readiness request.
export function PasswordResetPage({ mode }: { mode: PasswordResetMode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = safeAuthReturnTo(location.state?.returnTo);
  const client = useQueryClient();
  const mounted = useRef(false);
  const operation = useRef<symbol | null>(null);
  const secret = useRef('');
  const scrubbing = useRef(false);
  const submitFocus = useRef<HTMLElement | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const draft = usePasswordResetDraft(mode, client, location.key);
  const { fields, error, confirmForm, reset } = draft;
  const { email, password } = fields;
  const [busy, setBusy] = useState(false);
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
    reset();
    setFinished(false);
    setRateLimit(null);

    if (location.hash || location.search) {
      scrubbing.current = true;
      navigate(location.pathname, { replace: true, state: { returnTo } });
    }
  }, [location.hash, location.search, location.key, location.pathname, mode, navigate, returnTo, reset]);

  const accepted = mode === 'request' && finished;
  const needsResetLink = mode === 'confirm' && !hasToken && !finished;
  const showAvailability = !finished && !needsResetLink;
  const availability = usePasswordResetAvailability(showAvailability, busy);
  const { ready, recheck } = availability;
  useErrorToast(error && !rateLimit ? error : null);
  const { requestNewLink, signInLink, receipt, capture } = usePasswordResetFocus(submitFocus, fields, {
    accepted,
    busy,
    finished,
    needsResetLink,
    ready,
  });

  function clearResetCredentials() {
    secret.current = '';
    setHasToken(false);
    draft.clearPasswords();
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

    if (!draft.validateAndConfirm(form, confirmed, Boolean(secret.current))) {
      return;
    }

    const token = Symbol();
    operation.current = token;
    const current = () => mounted.current && operation.current === token;
    const initial = scanSession();
    capture(form, confirmed);
    setBusy(true);
    draft.clearErrors();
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

        const failure = passwordResetFailure(reason, mode);

        if ('limit' in failure) {
          setRateLimit(failure.limit);
        } else {
          draft.setError(failure.message);
        }
      }

      if (!completed) {
        // These are independent read-only checks; render the submission outcome while they run.
        await Promise.allSettled([
          mode === 'confirm' && shouldRecheckSession(reason) ? revalidateBrowserSession(client) : undefined,
          current() && code === 'PASSWORD_RESET_UNAVAILABLE' ? recheck() : undefined,
        ]);
      }
    } finally {
      if (current()) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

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
          {availability.showAvailabilityBlock ? (
            <PasswordResetAvailability availability={availability} busy={busy} />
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
            <PasswordResetForm
              mode={mode}
              fields={fields}
              busy={busy}
              ready={ready}
              availabilityIssue={availability.availabilityIssue}
              emailHint={EMAIL_ACCESS_HINT}
              submit={submit}
            />
          ) : null}
          {confirmForm && mode === 'confirm' && hasToken && !finished ? (
            <PasswordChangeDialog
              form={confirmForm}
              recovery
              onCancel={draft.cancelConfirmation}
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
