import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  LockKeyhole,
  LogOut,
  MonitorSmartphone,
  ScanLine,
  Settings2,
  UserRound,
} from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AccountBudgetPanel } from '@/features/auth/ui/AccountBudgetPanel/AccountBudgetPanel';
import { ChatConsentPanel } from '@/features/auth/ui/ChatConsentPanel/ChatConsentPanel';
import {
  ReportPreferencesPanel,
  type ReportPreferencesSuspension,
} from '@/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel';
import { logoutDemoUser, submitDemoCredentials } from '@/shared/api/auth/demoAuth';
import { BROWSER_SESSION_QUERY_KEY, readBrowserSession } from '@/shared/api/auth/readBrowserSession';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import { useSessionRecovery } from '@/shared/api/auth/useSessionRecovery';
import {
  invalidateConfirmedBrowserSession,
  revalidateBrowserSession,
} from '@/shared/api/auth/revalidateBrowserSession';
import {
  changePassword,
  revokeAllSessions,
  EMAIL_HINT,
  normalizeAuthEmail,
  validAuthPassword,
  securityErrorMessage,
  shouldRecheckSession,
} from '@/shared/api/auth/accountSecurity';
import { passwordGuidance } from './passwordGuidance';
import { ButtonLink } from '@/shared/ui/actions/ButtonLink';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { EmailField } from '@/shared/ui/fields/EmailField';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';

import { Button } from '@/shared/ui/actions/Button';
import {
  AccountSecurityForm,
  type AccountSecurityAction,
  type AccountSecurityDraft,
} from './ui/AccountSecurityForm/AccountSecurityForm';
import { AccountSessionPending } from './ui/AccountSessionPending/AccountSessionPending';
import './demo-auth.css';
import './auth-entry.css';

type Mode = 'register' | 'login' | 'account';
const emptySecurityDraft: AccountSecurityDraft = { currentPassword: '', newPassword: '', confirmation: '' };
const PASSWORD_ERROR = 'Пароль должен быть от 12 до 128 байт.';

export function DemoAuthPage({ mode }: { mode: Mode }) {
  const location = useLocation();
  // Route/mode changes retire the old form even when React would reuse its component.
  return <AuthPageScope key={JSON.stringify([mode, location.key])} mode={mode} />;
}

function AuthPageScope({ mode }: { mode: Mode }) {
  const mounted = useRef(false);
  const operation = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      operation.current = null;
    };
  }, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordVisited, setPasswordVisited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [credentialSubmitFocus, setCredentialSubmitFocus] = useState<'email' | 'password' | 'submit' | null>(
    null,
  );
  const [pendingAction, setPendingAction] = useState<AccountSecurityAction | 'logout' | null>(null);
  const [error, setError] = useState('');
  const [invalidField, setInvalidField] = useState<'email' | 'password' | null>(null);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [agreementError, setAgreementError] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const agreementCheckbox = useRef<HTMLInputElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  // Kept above the private-data gate so an ambiguous request does not erase a draft.
  const [securityDraft, setSecurityDraft] = useState({ owner: null as string | null, ...emptySecurityDraft });
  const [securitySection, setSecuritySection] = useState<{
    owner: string | null;
    section: AccountSecurityAction | null;
  }>({ owner: null, section: null });
  const [preferencesSection, setPreferencesSection] = useState<{ owner: string | null; open: boolean }>({
    owner: null,
    open: false,
  });
  const preferencesSuspension = useRef<ReportPreferencesSuspension>(null);
  const securityContainer = useRef<HTMLElement>(null);
  const suspendedSecurityFocus = useRef<{ owner: string; generation: number; id: string } | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = safeAuthReturnTo(location.state?.returnTo);
  const authState = { returnTo };
  const queryClient = useQueryClient();
  const canSuspendPreferences = useCallback(() => {
    const check = queryClient.getQueryState(['demo-auth', 'me']);
    return (
      mounted.current && !operation.current && check?.status === 'success' && check.fetchStatus !== 'idle'
    );
  }, [queryClient]);
  const discardPreferencesSuspension = useCallback(() => {
    const suspended = preferencesSuspension.current;
    if (suspended && suspended !== 'stale') suspended.focus?.guard.abort();
    preferencesSuspension.current = null;
  }, []);
  useLayoutEffect(() => {
    if (mode !== 'account') return;
    let lastOwner = scanSession().subject;
    const unsubscribe = subscribeScanSession(() => {
      discardPreferencesSuspension();
      const owner = scanSession().subject;
      // Revalidation temporarily hides the owner. Retire the UI operation only on a real switch.
      if (!owner || owner === lastOwner) return;
      if (lastOwner) {
        operation.current = null;
        setBusy(false);
        setPendingAction(null);
        setError('');
      }
      lastOwner = owner;
    });
    return () => {
      unsubscribe();
      discardPreferencesSuspension();
    };
  }, [mode, discardPreferencesSuspension]);
  const session = useQuery({
    queryKey: BROWSER_SESSION_QUERY_KEY,
    queryFn: ({ signal }) => readBrowserSession(queryClient, signal),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: 'always',
    refetchInterval: mode === 'account' ? 30_000 : false,
  });
  useSessionRecovery(mode === 'account' && session.isError);
  const identity = useScanSession();
  const checkingSession = session.isPending || session.isFetching || session.isPaused;
  const confirmedOwner =
    mode === 'account' && !checkingSession && session.isSuccess && session.data?.id === identity.subject
      ? identity.subject
      : null;
  const sessionError = mode === 'account' && !busy && !checkingSession && session.isError;
  useErrorToast(error || (sessionError ? 'Не удалось проверить вход.' : null));
  const suspendSecurityFocus = useCallback(
    (id: string) => {
      if (operation.current || !identity.subject) return;
      suspendedSecurityFocus.current = { owner: identity.subject, generation: identity.generation, id };
    },
    [identity.subject, identity.generation],
  );

  useLayoutEffect(() => {
    const focus = suspendedSecurityFocus.current;
    if (!focus) return;
    if (
      operation.current ||
      session.isError ||
      focus.owner !== identity.subject ||
      focus.generation !== identity.generation
    ) {
      suspendedSecurityFocus.current = null;
      return;
    }
    if (checkingSession) {
      // Listen only across this GET; footer/browser interactions must also cancel restoration.
      const cancel = () => {
        suspendedSecurityFocus.current = null;
      };
      document.addEventListener('focusin', cancel, true);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('keydown', cancel, true);
      window.addEventListener('blur', cancel);
      return () => {
        document.removeEventListener('focusin', cancel, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', cancel, true);
        window.removeEventListener('blur', cancel);
      };
    }
    suspendedSecurityFocus.current = null;
    if (confirmedOwner !== focus.owner || !document.hasFocus() || document.activeElement !== document.body)
      return;
    const target = document.getElementById(focus.id);
    if (
      target &&
      securityContainer.current?.contains(target) &&
      !target.matches(':disabled') &&
      (target.matches('summary') || !target.closest('details:not([open])'))
    ) {
      target.focus({ preventScroll: true });
    }
  }, [checkingSession, confirmedOwner, identity.subject, identity.generation, session.isError]);

  useLayoutEffect(
    () =>
      subscribeScanSession(() => {
        const owner = scanSession().subject;
        suspendedSecurityFocus.current = null;
        if (owner) {
          setSecurityDraft((previous) =>
            previous.owner && previous.owner !== owner ? { owner: null, ...emptySecurityDraft } : previous,
          );
          setSecuritySection((previous) =>
            previous.owner && previous.owner !== owner ? { owner: null, section: null } : previous,
          );
          setPreferencesSection((previous) =>
            previous.owner && previous.owner !== owner ? { owner: null, open: false } : previous,
          );
        }
      }),
    [],
  );
  useLayoutEffect(() => {
    const confirmedAnonymous = session.isSuccess && session.data === null && !session.isFetching;
    if (confirmedAnonymous || (identity.subject && securityDraft.owner !== identity.subject)) {
      setSecurityDraft((previous) =>
        previous.owner === null &&
        !previous.currentPassword &&
        !previous.newPassword &&
        !previous.confirmation
          ? previous
          : { owner: null, ...emptySecurityDraft },
      );
    }
  }, [identity.subject, securityDraft.owner, session.isSuccess, session.data, session.isFetching]);
  useLayoutEffect(() => {
    const confirmedAnonymous = session.isSuccess && session.data === null && !checkingSession;
    if (
      confirmedAnonymous ||
      (identity.subject && securitySection.owner && securitySection.owner !== identity.subject)
    ) {
      setSecuritySection((previous) => (previous.owner === null ? previous : { owner: null, section: null }));
      suspendedSecurityFocus.current = null;
    }
  }, [checkingSession, identity.subject, securitySection.owner, session.isSuccess, session.data]);
  useLayoutEffect(() => {
    const confirmedAnonymous = session.isSuccess && session.data === null && !checkingSession;
    if (
      confirmedAnonymous ||
      (identity.subject && preferencesSection.owner && preferencesSection.owner !== identity.subject)
    ) {
      setPreferencesSection((previous) =>
        previous.owner === null ? previous : { owner: null, open: false },
      );
    }
  }, [checkingSession, identity.subject, preferencesSection.owner, session.isSuccess, session.data]);

  async function secureAccount(action: AccountSecurityAction) {
    if (operation.current || !mounted.current) return;
    const initial = scanSession();
    if (!initial.subject || session.data?.id !== initial.subject || securityDraft.owner !== initial.subject) {
      setError('Введите текущий пароль.');
      return;
    }

    const token = Symbol();
    operation.current = token;
    const current = () => mounted.current && operation.current === token;
    setBusy(true);
    setPendingAction(action);
    setError('');
    let completed = false;
    let leaving = false;
    try {
      if (action === 'change-password')
        await changePassword(securityDraft.currentPassword, securityDraft.newPassword);
      else await revokeAllSessions(securityDraft.currentPassword);
      completed = true;
      if (current()) setSecurityDraft({ owner: null, ...emptySecurityDraft });
      const invalidated =
        current() && scanSession().generation === initial.generation
          ? await invalidateConfirmedBrowserSession(queryClient)
          : false;
      if (current() && invalidated) {
        navigate('/login', {
          replace: true,
          state: {
            sessionNotice:
              action === 'change-password'
                ? 'Пароль изменён. Все сессии завершены — войдите с новым паролем.'
                : 'Все сессии завершены. Войдите заново.',
          },
        });
        leaving = true;
      } else {
        // A late response may clear the cookie, but cannot act for a newly displayed owner.
        await revalidateBrowserSession(queryClient);
        if (current()) setError('Запрос выполнен. Проверьте вход.');
      }
    } catch (reason) {
      const message = completed
        ? 'Запрос выполнен. Не удалось подтвердить вход.'
        : securityErrorMessage(reason);
      if (!completed && shouldRecheckSession(reason)) {
        try {
          await revalidateBrowserSession(queryClient);
        } catch {
          // Keep the action error while the account waits for the next session check.
        }
      }
      if (current()) setError(message);
    } finally {
      // Keep the account gate from replacing this transition and dropping the success notice.
      if (current() && !leaving) {
        operation.current = null;
        setBusy(false);
        setPendingAction(null);
      }
    }
  }

  async function authenticate(action: 'login' | 'register' | 'logout') {
    if (operation.current || !mounted.current) return;
    if (action !== 'logout') {
      const field =
        emailInput.current?.validity.typeMismatch || !normalizeAuthEmail(email)
          ? 'email'
          : !validAuthPassword(password)
            ? 'password'
            : null;
      setInvalidField(field);
      if (field) {
        setError('');
        (field === 'email' ? emailInput : passwordInput).current?.focus();
        return;
      }
      if (action === 'register' && !agreementAccepted) {
        setError('');
        setAgreementError(true);
        agreementCheckbox.current?.focus();
        return;
      }
    }
    const token = Symbol();
    operation.current = token;
    const current = () => mounted.current && operation.current === token;
    const initiatingGeneration = scanSession().generation;
    if (action !== 'logout') {
      // Keep the active control focusable while the operation guard blocks repeat submissions.
      const focused = document.activeElement;
      setCredentialSubmitFocus(
        focused === emailInput.current
          ? 'email'
          : focused === passwordInput.current
            ? 'password'
            : focused === submitButton.current
              ? 'submit'
              : null,
      );
    }
    setBusy(true);
    setPendingAction(action === 'logout' ? 'logout' : null);
    setError('');
    let expectedSubject: string | null = null;
    let failure = '';
    let leaving = false;
    const verificationError =
      action === 'logout' ? 'Не удалось подтвердить выход.' : 'Не удалось подтвердить вход.';
    try {
      if (action === 'logout') {
        await logoutDemoUser();
        if (scanSession().generation === initiatingGeneration) {
          // A confirmed logout retires pending launch keys even if the follow-up GET is unavailable.
          await invalidateConfirmedBrowserSession(queryClient);
        }
      } else {
        expectedSubject = (await submitDemoCredentials(action, email, password)).id;
      }
    } catch (reason) {
      failure = reason instanceof Error ? reason.message : verificationError;
    }
    try {
      // Do not publish the POST payload. Even a lost/late reply may have set a server cookie.
      const verified = await revalidateBrowserSession(queryClient);
      if (!current()) return;
      if (failure) setError(failure);
      else if (verified === undefined || (verified?.id ?? null) !== expectedSubject)
        setError(verificationError);
      else {
        setPassword('');
        setPasswordVisible(false);
        navigate(action === 'logout' ? '/login' : returnTo, { replace: true });
        leaving = true;
      }
    } catch {
      if (current()) setError(failure || verificationError);
    } finally {
      if (current() && !leaving) {
        operation.current = null;
        setBusy(false);
        setPendingAction(null);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void authenticate(mode === 'register' ? 'register' : 'login');
  }

  function logout() {
    if (operation.current) return;
    setSecuritySection({ owner: null, section: null });
    setPreferencesSection({ owner: null, open: false });
    discardPreferencesSuspension();
    suspendedSecurityFocus.current = null;
    void authenticate('logout');
  }

  if (
    mode === 'account' &&
    !checkingSession &&
    session.isSuccess &&
    session.data === null &&
    !busy &&
    !error
  ) {
    return <Navigate to="/login" replace state={authState} />;
  }

  const guidance = passwordGuidance(password);
  // Even an empty field can blur between pointer-down and pointer-up on the submit button.
  const showPasswordGuide = mode === 'register' && (passwordVisited || password.length > 0);
  const passwordDescription =
    [
      invalidField === 'password' ? 'auth-password-error' : null,
      showPasswordGuide ? 'auth-password-guide' : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  const preferencesOpen = preferencesSection.owner === identity.subject && preferencesSection.open;

  return (
    <main className={mode === 'account' ? 'demo-auth demo-auth--account' : 'demo-auth demo-auth--entry'}>
      <div className="demo-auth__frame">
        <header className="demo-auth__header">
          <Link to="/" className="demo-auth__brand" aria-label="OCI / VISION — на главную">
            <span className="demo-auth__brand-mark">
              <ScanLine size={22} aria-hidden="true" />
            </span>
            <span>
              OCI <span className="demo-auth__brand-slash">/</span> VISION
            </span>
          </Link>
          <ThemeToggle />
          <Link to={mode === 'account' ? '/scans' : '/'} className="demo-auth__back">
            <ArrowLeft size={17} aria-hidden="true" /> {mode === 'account' ? 'Мои проверки' : 'На главную'}
          </Link>
        </header>
        {mode === 'account' ? (
          <div className="demo-auth__account">
            <header className="demo-auth__account-heading">
              <h1 id="auth-title">Аккаунт</h1>
            </header>
            {pendingAction ? (
              <p role="status" className="sr-only">
                {pendingAction === 'logout'
                  ? 'Выходим…'
                  : pendingAction === 'change-password'
                    ? 'Меняем пароль…'
                    : 'Завершаем сеансы…'}
              </p>
            ) : null}
            {checkingSession || (!session.isError && session.data && !confirmedOwner) ? (
              <AccountSessionPending paused={session.isPaused} />
            ) : session.data && confirmedOwner ? (
              <>
                <div className="demo-auth__overview">
                  <section
                    className="demo-auth__panel demo-auth__identity"
                    aria-labelledby="account-identity-title"
                  >
                    <div className="demo-auth__identity-copy">
                      <span className="demo-auth__avatar" aria-hidden="true">
                        <UserRound size={28} />
                      </span>
                      <div>
                        <h2 id="account-identity-title">Email</h2>
                        <p className="demo-auth__email">{session.data.email}</p>
                      </div>
                    </div>
                    <div className="demo-auth__scan-actions">
                      <ButtonLink variant="account-primary" to="/scans/new">
                        <ScanLine size={19} aria-hidden="true" /> Проверить образ{' '}
                        <ArrowRight size={18} aria-hidden="true" />
                      </ButtonLink>
                    </div>
                  </section>
                  <AccountBudgetPanel key={JSON.stringify(identity)} subject={session.data.id} />
                </div>
                <div className="demo-auth__account-layout">
                  <section
                    className="demo-auth__panel demo-auth__account-settings"
                    aria-labelledby="account-settings-title"
                    ref={securityContainer}
                  >
                    <div className="demo-auth__section-heading">
                      <span className="demo-auth__section-icon" aria-hidden="true">
                        <LockKeyhole size={21} />
                      </span>
                      <h2 id="account-settings-title">Безопасность</h2>
                    </div>
                    <AccountSecurityForm
                      key={session.data.id}
                      draft={securityDraft.owner === identity.subject ? securityDraft : emptySecurityDraft}
                      disabled={busy}
                      pendingAction={pendingAction}
                      openSection={
                        securitySection.owner === identity.subject ? securitySection.section : null
                      }
                      onSectionChange={(section) => setSecuritySection({ owner: identity.subject, section })}
                      onSuspendFocus={suspendSecurityFocus}
                      onClearError={() => setError('')}
                      onChange={(draft) => setSecurityDraft({ ...draft, owner: identity.subject })}
                      onSubmit={(action) => void secureAccount(action)}
                    />
                  </section>
                  <section
                    className="demo-auth__panel demo-auth__settings"
                    aria-labelledby="account-preferences-title"
                  >
                    <div className="demo-auth__section-heading">
                      <span className="demo-auth__section-icon" aria-hidden="true">
                        <Settings2 size={21} />
                      </span>
                      <h2 id="account-preferences-title">Отчёты</h2>
                    </div>

                    <details className="demo-auth__preferences" key={session.data.id} open={preferencesOpen}>
                      <summary
                        id="account-report-preferences"
                        className="demo-auth__disclosure"
                        onClick={(event) => {
                          event.preventDefault();
                          if (!confirmedOwner || pendingAction === 'logout') return;
                          setPreferencesSection((previous) => ({
                            owner: confirmedOwner,
                            open: previous.owner !== confirmedOwner || !previous.open,
                          }));
                        }}
                      >
                        <Settings2 size={21} aria-hidden="true" />
                        <span className="demo-auth__disclosure-title">Настройки отчётов</span>
                        <ChevronDown className="demo-auth__chevron" size={20} aria-hidden="true" />
                      </summary>
                      {pendingAction !== 'logout' ? (
                        <ReportPreferencesPanel
                          key={session.data.id}
                          subject={session.data.id}
                          visible={preferencesOpen}
                          disabled={busy}
                          suspension={preferencesSuspension}
                          canSuspend={canSuspendPreferences}
                        />
                      ) : null}
                    </details>
                    {confirmedOwner ? <ChatConsentPanel subject={confirmedOwner} disabled={busy} /> : null}
                  </section>
                </div>
                <section
                  className="demo-auth__panel demo-auth__session"
                  aria-labelledby="account-session-title"
                >
                  <div className="demo-auth__section-heading">
                    <span className="demo-auth__section-icon" aria-hidden="true">
                      <MonitorSmartphone size={21} />
                    </span>
                    <h2 id="account-session-title">Сеанс</h2>
                  </div>
                  <div className="demo-auth__logout">
                    <Button
                      variant="account-secondary"
                      type="button"
                      aria-describedby="account-logout-effect"
                      onClick={logout}
                      disabled={busy}
                    >
                      <LogOut size={17} aria-hidden="true" />{' '}
                      {pendingAction === 'logout' ? 'Выходим…' : 'Выйти из аккаунта'}
                    </Button>
                    <details className="demo-auth__action-help">
                      <summary>Выход с этого устройства</summary>
                      <p id="account-logout-effect">На других устройствах вход сохранится.</p>
                    </details>
                  </div>
                </section>
                <Link className="demo-auth__text-link demo-auth__account-demo" to="/demo/scans">
                  Открыть демо
                </Link>
              </>
            ) : !busy ? (
              <Link className="demo-auth__text-link" to="/login" state={authState}>
                Войти
              </Link>
            ) : null}
          </div>
        ) : (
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
              <h1 id="auth-title">{mode === 'register' ? 'Создать аккаунт' : 'Вход'}</h1>

              {mode === 'login' && typeof location.state?.sessionNotice === 'string' ? (
                <p role="status" className="demo-auth__success">
                  <Check size={18} aria-hidden="true" /> {location.state.sessionNotice}
                </p>
              ) : null}
              <p aria-live="polite" className="sr-only">
                {busy ? (mode === 'register' ? 'Создаём аккаунт…' : 'Входим в аккаунт…') : ''}
              </p>
              <form noValidate onSubmit={submit} aria-busy={busy}>
                <div className="demo-auth__field">
                  <EmailField
                    id="demo-auth-email"
                    label="Email"
                    ref={emailInput}
                    name="email"
                    spellCheck={false}
                    aria-invalid={invalidField === 'email' || undefined}
                    aria-describedby={invalidField === 'email' ? 'auth-email-error' : undefined}
                    value={email}
                    disabled={busy && credentialSubmitFocus !== 'email'}
                    readOnly={busy && credentialSubmitFocus === 'email'}
                    onChange={(event) => {
                      const { value, validity } = event.currentTarget;
                      setEmail(value);
                      if (invalidField === 'email' && !validity.typeMismatch && normalizeAuthEmail(value)) {
                        setInvalidField(null);
                      }
                    }}
                  />
                  {invalidField === 'email' ? (
                    <p id="auth-email-error" role="alert" className="demo-auth__error">
                      {EMAIL_HINT}
                    </p>
                  ) : null}
                </div>
                <div className="demo-auth__field">
                  <label htmlFor="demo-auth-password">Пароль</label>
                  <div className="demo-auth__password-control">
                    <input
                      id="demo-auth-password"
                      ref={passwordInput}
                      name="password"
                      type={passwordVisible ? 'text' : 'password'}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      aria-describedby={passwordDescription}
                      aria-invalid={invalidField === 'password' || undefined}
                      maxLength={128}
                      required
                      value={password}
                      disabled={busy && credentialSubmitFocus !== 'password'}
                      readOnly={busy && credentialSubmitFocus === 'password'}
                      onFocus={() => setPasswordVisited(true)}
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        setPassword(value);
                        if (invalidField === 'password' && validAuthPassword(value)) setInvalidField(null);
                      }}
                    />
                    <button
                      type="button"
                      className="demo-auth__password-toggle"
                      aria-label={passwordVisible ? 'Скрыть пароль' : 'Показать пароль'}
                      aria-pressed={passwordVisible}
                      aria-controls="demo-auth-password"
                      disabled={busy && credentialSubmitFocus === 'password'}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setPasswordVisible((visible) => !visible)}
                    >
                      {passwordVisible ? (
                        <EyeOff size={19} aria-hidden="true" />
                      ) : (
                        <Eye size={19} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {invalidField === 'password' ? (
                    <p id="auth-password-error" role="alert" className="demo-auth__error">
                      {PASSWORD_ERROR}
                    </p>
                  ) : null}
                  {showPasswordGuide ? (
                    <div id="auth-password-guide" className="demo-auth__password-guide">
                      <div className="demo-auth__password-guide-head">
                        <p>Стандарты пароля</p>
                        <p
                          role="status"
                          className="demo-auth__password-strength-label"
                          data-tone={guidance.tone}
                        >
                          {guidance.label}
                        </p>
                      </div>
                      <div
                        className="demo-auth__password-strength"
                        data-strength={guidance.score}
                        aria-hidden="true"
                      >
                        <span />
                        <span />
                        <span />
                        <span />
                      </div>
                      <p className="demo-auth__password-guide-note">
                        Обязательно: 12–128 байт. Для надёжности:
                      </p>
                      <ul aria-label="Рекомендации для надёжного пароля">
                        {guidance.rules.map((rule) => (
                          <li key={rule.id} data-met={rule.met || undefined}>
                            <span aria-hidden="true">{rule.met ? '✓' : '·'}</span> {rule.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
                {mode === 'register' ? (
                  <div className="demo-auth__field demo-auth__agreement">
                    <label className="demo-auth__agreement-row" htmlFor="demo-auth-agreement">
                      <input
                        id="demo-auth-agreement"
                        ref={agreementCheckbox}
                        name="agreement"
                        type="checkbox"
                        checked={agreementAccepted}
                        disabled={busy}
                        aria-invalid={agreementError || undefined}
                        aria-describedby={agreementError ? 'auth-agreement-error' : undefined}
                        onChange={(event) => {
                          setAgreementAccepted(event.currentTarget.checked);
                          if (event.currentTarget.checked) setAgreementError(false);
                        }}
                      />
                      <span>Принимаю пользовательское соглашение</span>
                    </label>
                    <p className="demo-auth__agreement-link">
                      <AgreementLink label="Открыть текст соглашения" />
                    </p>
                    {agreementError ? (
                      <p id="auth-agreement-error" role="alert" className="demo-auth__error">
                        Примите пользовательское соглашение, чтобы создать аккаунт.
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <Button
                  ref={submitButton}
                  variant="account-primary"
                  type="submit"
                  disabled={busy && credentialSubmitFocus !== 'submit'}
                  aria-disabled={busy && credentialSubmitFocus === 'submit' ? true : undefined}
                >
                  <LockKeyhole size={18} aria-hidden="true" />{' '}
                  {mode === 'register' ? 'Создать аккаунт' : 'Войти'}
                </Button>
              </form>
              <div className="demo-auth__entry-links">
                {mode === 'login' ? (
                  <div className="demo-auth__entry-secondary">
                    <Link
                      className="demo-auth__text-link demo-auth__reset-note"
                      to="/forgot-password"
                      state={authState}
                    >
                      Забыли пароль?
                    </Link>
                    <p className="demo-auth__agreement-link">
                      <AgreementLink label="Пользовательское соглашение" />
                    </p>
                  </div>
                ) : null}
                <p className="demo-auth__switch">
                  {mode === 'register' ? (
                    <Link to="/login" state={authState}>
                      Войти
                    </Link>
                  ) : (
                    <Link to="/register" state={authState}>
                      Зарегистрироваться
                    </Link>
                  )}
                </p>
                <Link className="demo-auth__demo-link" to="/demo/scans">
                  Посмотреть пример без входа <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
