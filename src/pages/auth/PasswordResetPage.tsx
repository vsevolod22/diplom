import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AuthSecurityError,
  confirmPasswordReset,
  getPasswordResetStatus,
  normalizeAuthEmail,
  PASSWORD_HINT,
  requestPasswordReset,
  securityErrorMessage,
  shouldRecheckSession,
  validAuthPassword,
  validResetToken,
} from '@/shared/api/auth/accountSecurity';
import { invalidateConfirmedBrowserSession, revalidateBrowserSession } from '@/shared/api/auth/revalidateBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import './demo-auth.css';

type Mode = 'request' | 'confirm';
type FieldError = { field: 'email' | 'confirmation'; message: string };

const INVALID_EMAIL = 'Введите корректный email длиной не более 254 байт UTF-8.';
const EMAIL_ACCESS_HINT =
  'Для сброса пароля нужна ссылка из письма. Если нет доступа к почте аккаунта, сначала восстановите доступ к ней.';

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
  const retryFocus = useRef<HTMLButtonElement | null>(null);
  const requestFocus = useRef<HTMLElement | null>(null);
  const confirmFocus = useRef<{ trigger: HTMLElement; requestNew: boolean } | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const confirmationField = useRef<HTMLInputElement>(null);
  const requestNewLink = useRef<HTMLAnchorElement>(null);
  const receipt = useRef<HTMLParagraphElement>(null);
  const [hasToken, setHasToken] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; operation.current = null; };
  }, []);
  useLayoutEffect(() => {
    if (!location.hash && !location.search && scrubbing.current) {
      scrubbing.current = false;
      return;
    }
    // Neither query tokens nor extra fragment fields are accepted. Never echo the input.
    const candidate = mode === 'confirm' && !location.search && /^#token=[A-Za-z0-9_-]{43}$/.test(location.hash)
      ? location.hash.slice(7) : '';
    secret.current = validResetToken(candidate) ? candidate : '';
    setHasToken(Boolean(secret.current));
    operation.current = null;
    retryFocus.current = null;
    requestFocus.current = null;
    confirmFocus.current = null;
    setBusy(false);
    setPassword('');
    setConfirmation('');
    setError('');
    setFieldError(null);
    setAccepted(false);
    if (location.hash || location.search) {
      scrubbing.current = true;
      navigate(location.pathname, { replace: true, state: { returnTo } });
    }
  }, [location.hash, location.search, location.key, location.pathname, mode, navigate, returnTo]);

  const readiness = useQuery({
    queryKey: ['auth', 'password-reset', 'status'],
    queryFn: ({ signal }) => getPasswordResetStatus(signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
  const ready = readiness.isSuccess && !readiness.isFetching && readiness.data.available && !unavailable;
  const retryDisabled = busy || readiness.isFetching;

  useLayoutEffect(() => {
    if (!ready || !retryFocus.current) return;
    const trigger = retryFocus.current;
    retryFocus.current = null;
    if (document.activeElement !== trigger && document.activeElement !== document.body) return;
    const target = accepted ? receipt : mode === 'confirm' && !hasToken ? requestNewLink : firstField;
    target.current?.focus();
  }, [ready, accepted, mode, hasToken]);

  useLayoutEffect(() => {
    if (!accepted || !requestFocus.current) return;
    const trigger = requestFocus.current;
    requestFocus.current = null;
    // A submitted form is replaced by the receipt. Don't reclaim focus from another control.
    if (document.activeElement === trigger || document.activeElement === document.body) {
      receipt.current?.focus();
    }
  }, [accepted]);

  useLayoutEffect(() => {
    if (!fieldError) return;
    const field = fieldError.field === 'email' ? firstField : confirmationField;
    field.current?.focus();
  }, [fieldError]);

  useLayoutEffect(() => {
    const focus = confirmFocus.current;
    if (!focus) return;
    const { trigger } = focus;
    if (!busy) {
      confirmFocus.current = null;
      // Disabling the form can blur the trigger to body without a user moving focus.
      if (
        !hasToken &&
        focus.requestNew &&
        (document.activeElement === trigger || document.activeElement === document.body)
      ) {
        requestNewLink.current?.focus();
      }
      return;
    }

    const release = () => {
      confirmFocus.current = null;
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
  }, [busy, hasToken]);

  function showFieldError(field: FieldError['field'], message: string) {
    setError('');
    setFieldError({ field, message });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || operation.current || !mounted.current || accepted) return;
    if (mode === 'request' && !normalizeAuthEmail(email)) {
      showFieldError('email', INVALID_EMAIL);
      return;
    }
    if (mode === 'confirm') {
      if (!secret.current || !validAuthPassword(password)) {
        setFieldError(null);
        setError(!secret.current ? 'Откройте действительную ссылку из письма.' : PASSWORD_HINT);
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
    const trigger = active instanceof HTMLElement && event.currentTarget.contains(active) ? active : null;
    requestFocus.current = mode === 'request' ? trigger : null;
    confirmFocus.current = mode === 'confirm' && trigger ? { trigger, requestNew: false } : null;
    setBusy(true);
    setError('');
    setFieldError(null);
    let completed = false;
    try {
      if (mode === 'request') {
        await requestPasswordReset(email);
        if (current()) setAccepted(true);
        return;
      }
      await confirmPasswordReset(secret.current, password);
      completed = true;
      if (current()) {
        secret.current = '';
        setHasToken(false);
        setPassword('');
        setConfirmation('');
      }
      const invalidated = current() && scanSession().generation === initial.generation
        ? await invalidateConfirmedBrowserSession(client) : false;
      if (current() && invalidated) {
        navigate('/login', { replace: true, state: { returnTo, sessionNotice: 'Пароль изменён, прежние сессии этого аккаунта завершены. Войдите с новым паролем.' } });
      } else {
        await revalidateBrowserSession(client);
        if (current()) setError('Пароль изменён. Сессия браузера изменилась; перейдите ко входу.');
      }
    } catch (reason) {
      let message = completed ? 'Пароль изменён, но сессию проверить не удалось. Перейдите ко входу; запрос смены повторять не нужно.' : securityErrorMessage(reason);
      if (!completed && mode === 'confirm' && shouldRecheckSession(reason)) {
        try { await revalidateBrowserSession(client); }
        catch { message += ' Сессию проверить не удалось; автоматического повтора не будет.'; }
      }
      if (current()) {
        if (reason instanceof AuthSecurityError && reason.code === 'PASSWORD_RESET_UNAVAILABLE') setUnavailable(true);
        if (reason instanceof AuthSecurityError && reason.code === 'INVALID_RESET_TOKEN') {
          if (!completed && confirmFocus.current) confirmFocus.current.requestNew = true;
          secret.current = '';
          setHasToken(false);
        }
        setError(message);
      }
    } finally {
      if (current()) { operation.current = null; setBusy(false); }
    }
  }

  async function checkAvailability(trigger: HTMLButtonElement) {
    if (retryDisabled) return;
    retryFocus.current = document.activeElement === trigger ? trigger : null;
    const result = await readiness.refetch({ cancelRefetch: false });
    if (mounted.current && result.isSuccess) setUnavailable(false);
  }

  const invalidEmail = fieldError?.field === 'email';
  const invalidConfirmation = fieldError?.field === 'confirmation';

  return (
    <main className="demo-auth demo-auth--recovery">
      <div className="demo-auth__frame">
        <header className="demo-auth__header">
          <Link className="demo-auth__brand" to="/">OCI / VISION</Link>
          <Link to="/login" state={{ returnTo }}>Ко входу</Link>
        </header>
        <section className="demo-auth__panel demo-auth__recovery" aria-labelledby="recovery-title">
          <h1 id="recovery-title">{mode === 'request' ? 'Восстановить доступ' : 'Задать новый пароль'}</h1>
          {readiness.isPending || readiness.isFetching ? <p role="status">Проверяем доступность восстановления…</p> : null}
          {readiness.isError ? <p role="alert">Не удалось проверить доступность восстановления. Запрос на смену пароля не отправлен.</p> : null}
          {!readiness.isFetching && (unavailable || (readiness.isSuccess && !readiness.data.available)) ? (
            <p role="status">Восстановление сейчас недоступно. {readiness.data?.available === false && readiness.data.reason === 'AUTH_UNAVAILABLE'
              ? 'Сервис аккаунтов недоступен; оператору сайта нужно проверить его работу.'
              : 'Оператору сайта нужно настроить и проверить доставку ссылок восстановления.'} Письмо не отправлено.</p>
          ) : null}
          {!ready ? (
            <button
              className="demo-auth__submit"
              type="button"
              aria-disabled={retryDisabled}
              onClick={(event) => void checkAvailability(event.currentTarget)}
              onBlur={(event) => {
                if (event.relatedTarget) retryFocus.current = null;
              }}
            >
              Повторить проверку доступности
            </button>
          ) : null}
          {mode === 'confirm' && !hasToken ? (
            <>
              <p>
                Действительная ссылка не найдена. Откройте ссылку из письма или{' '}
                <Link ref={requestNewLink} to="/forgot-password" state={{ returnTo }}>
                  запросите новую
                </Link>
                . После перезагрузки страницы ссылку нужно открыть заново.
              </p>
              <p className="demo-auth__hint">{EMAIL_ACCESS_HINT}</p>
            </>
          ) : null}
          {accepted ? (
            <p ref={receipt} tabIndex={-1} role="status">
              Запрос принят. Проверьте почту. Это не подтверждение отправки или доставки письма.
            </p>
          ) : (
            <form
              onSubmit={submit}
              aria-busy={busy}
              aria-describedby={mode === 'confirm' ? 'recovery-help' : undefined}
              onBlur={(event) => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                  requestFocus.current = null;
                }
              }}
            >
              <fieldset disabled={!ready || busy || (mode === 'confirm' && !hasToken)}>
                <legend className="sr-only">{mode === 'request' ? 'Email для восстановления' : 'Новый пароль'}</legend>
                {mode === 'request' ? (
                  <>
                    <label htmlFor="recovery-email">Email аккаунта</label>
                    <input
                      ref={firstField}
                      id="recovery-email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      aria-invalid={invalidEmail || undefined}
                      aria-describedby={invalidEmail ? 'recovery-email-error recovery-help' : 'recovery-help'}
                      value={email}
                      onInvalid={(event) => {
                        event.preventDefault();
                        showFieldError('email', INVALID_EMAIL);
                      }}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (invalidEmail) setFieldError(null);
                      }}
                    />
                    {invalidEmail ? (
                      <p id="recovery-email-error" role="alert" className="demo-auth__error">
                        {fieldError.message}
                      </p>
                    ) : null}
                    <p id="recovery-help" className="demo-auth__hint">
                      {EMAIL_ACCESS_HINT} Ответ не раскрывает, зарегистрирован ли этот адрес.
                    </p>
                  </>
                ) : (
                  <>
                    <label htmlFor="recovery-password">Новый пароль</label>
                    <input
                      ref={firstField}
                      id="recovery-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        if (invalidConfirmation) setFieldError(null);
                      }}
                    />
                    <label htmlFor="recovery-confirmation">Повторите новый пароль</label>
                    <input
                      ref={confirmationField}
                      id="recovery-confirmation"
                      type="password"
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      aria-invalid={invalidConfirmation || undefined}
                      aria-describedby={invalidConfirmation ? 'recovery-confirmation-error' : undefined}
                      value={confirmation}
                      onChange={(event) => {
                        setConfirmation(event.target.value);
                        if (invalidConfirmation) setFieldError(null);
                      }}
                    />
                    {invalidConfirmation ? (
                      <p id="recovery-confirmation-error" role="alert" className="demo-auth__error">
                        {fieldError.message}
                      </p>
                    ) : null}
                    <p id="recovery-help" className="demo-auth__hint">{PASSWORD_HINT} После смены нужно войти заново. Сессия в этом браузере тоже завершится, даже если здесь открыт другой аккаунт.</p>
                  </>
                )}
                <button className="demo-auth__submit" type="submit">{busy ? 'Подождите…' : mode === 'request' ? 'Запросить восстановление' : 'Сохранить новый пароль'}</button>
              </fieldset>
            </form>
          )}
          {error ? <p role="alert" className="demo-auth__error">{error}</p> : null}
          <p><Link to="/login" state={{ returnTo }}>Вернуться ко входу</Link></p>
        </section>
      </div>
    </main>
  );
}
