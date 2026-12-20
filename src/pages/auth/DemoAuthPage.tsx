import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { WorkspaceNotifications } from '@/features/scan-notifications/WorkspaceNotifications/WorkspaceNotifications';
import {
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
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
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { AccountBudgetPanel } from '@/features/auth/ui/AccountBudgetPanel/AccountBudgetPanel';
import {
  ChatConsentPanel,
  type ChatConsentRevocation,
} from '@/features/auth/ui/ChatConsentPanel/ChatConsentPanel';
import {
  ReportPreferencesPanel,
  ReportPreferencesPreview,
  type ReportPreferencesEdit,
  type ReportPreferencesSuspension,
} from '@/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { UnsavedPreference } from '@/shared/ui/feedback/unsavedPreference';
import { AuthRateLimitError, logoutDemoUser, submitDemoCredentials } from '@/shared/api/auth/demoAuth';
import { BROWSER_SESSION_QUERY_KEY, readBrowserSession } from '@/shared/api/auth/readBrowserSession';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { useLogoutPending } from '@/shared/api/auth/useLogoutPending';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import { useSessionRecovery } from '@/shared/api/auth/useSessionRecovery';
import {
  invalidateConfirmedBrowserSession,
  revalidateBrowserSession,
} from '@/shared/api/auth/revalidateBrowserSession';
import {
  AuthSecurityError,
  changePassword,
  revokeAllSessions,
  EMAIL_HINT,
  normalizeAuthEmail,
  validAuthPassword,
  securityErrorMessage,
  shouldRecheckSession,
} from '@/shared/api/auth/accountSecurity';
import { useRateLimitWait, type RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { passwordGuidance, passwordLength } from './passwordGuidance';
import {
  bindRegistrationLogin,
  consumeRegistrationDraft,
  preserveRegistration,
  registrationFlow,
  resumeRegistration,
} from './registrationFlow';
import { bindGuestEmail, guestEmail, rememberGuestEmail, updateLinkedEmail } from './guestEmail';
import { PasswordLengthFeedback } from './ui/PasswordLengthFeedback/PasswordLengthFeedback';
import { ButtonLink } from '@/shared/ui/actions/ButtonLink';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { AgreementNavigationContext, isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';
import { EmailField } from '@/shared/ui/fields/EmailField';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';

import { Button } from '@/shared/ui/actions/Button';
import {
  AccountSecurityForm,
  type AccountSecurityAction,
  type AccountSecurityDraft,
} from './ui/AccountSecurityForm/AccountSecurityForm';
import { AccountSessionPending } from './ui/AccountSessionPending/AccountSessionPending';
import { useAccountView } from './useAccountView';
import { pendingAccountAction, startAccountAction } from './pendingAccountAction';
import './demo-auth.css';
import './auth-entry.css';

type Mode = 'register' | 'login' | 'account';
const emptySecurityDraft: AccountSecurityDraft = {
  currentPassword: '',
  revokePassword: '',
  newPassword: '',
  confirmation: '',
};

function rateLimitWaitFromDeadline(retryAt: number | null, now = Date.now()): RateLimitWait {
  if (retryAt !== null && retryAt > now) {
    return { retryAt, deadlineKnown: true };
  }

  if (retryAt !== null) {
    return { retryAt: now, deadlineKnown: true };
  }

  // Without a usable Retry-After, pause locally instead of allowing immediate repeats.
  return { retryAt: now + 60_000, deadlineKnown: false };
}

export function DemoAuthPage({ mode }: { mode: Mode }) {
  const location = useLocation();

  // Route/mode changes retire the old form even when React would reuse its component.
  return <AuthPageScope key={JSON.stringify([mode, location.key])} mode={mode} />;
}

function AuthPageScope({ mode }: { mode: Mode }) {
  const registering = mode === 'register';
  const location = useLocation();
  const navigationType = useNavigationType();
  const queryClient = useQueryClient();
  const beforeAgreement = useContext(AgreementNavigationContext);
  const [registration] = useState(() => registrationFlow(queryClient, location.key));
  const registrationState = useSyncExternalStore(registration.subscribe, registration.read);
  const mounted = useRef(false);
  const operation = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      operation.current = null;
    };
  }, []);
  const [initialRegisterDraft] = useState(() => (registering ? registration.draft : null));
  const [email, setEmail] = useState(() =>
    mode === 'login' ? guestEmail(queryClient, 'login', location.key) : (initialRegisterDraft?.email ?? ''),
  );
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [localBusy, setBusy] = useState(false);
  const logoutPending = useLogoutPending();
  const busy = registering ? registrationState.busy : localBusy || (mode === 'account' && logoutPending);
  const [credentialSubmitFocus, setCredentialSubmitFocus] = useState<'email' | 'password' | 'submit' | null>(
    null,
  );
  const [loginRateLimit, setCredentialRateLimit] = useState<RateLimitWait | null>(null);
  const credentialRateLimit = registering ? registrationState.rateLimit : loginRateLimit;
  const credentialRateLimitWait = useRateLimitWait(credentialRateLimit, busy);
  const [securityRateLimit, setSecurityRateLimit] = useState<
    (RateLimitWait & { action: AccountSecurityAction }) | null
  >(null);
  const [localAction, setPendingAction] = useState<AccountSecurityAction | 'logout' | null>(null);
  const pendingAction = mode === 'account' && logoutPending ? 'logout' : localAction;
  const [error, setError] = useState('');
  const [invalidEmail, setInvalidEmail] = useState(false);
  const [checkPassword, setCheckPassword] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(
    initialRegisterDraft?.agreementAccepted ?? false,
  );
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
  const submittedPreferences = useRef<ReportPreferencesEdit>(null);
  const pendingRevocation = useRef<ChatConsentRevocation | null>(null);
  const guardReportClick = useClickGuard();
  const registerReportGuard = useContext(UnsavedPreference);
  const [reportEditGeneration, setReportEditGeneration] = useState<number | null>(null);
  const [revokingGeneration, setRevokingGeneration] = useState<number | null>(null);
  const navigate = useNavigate();
  const returnTo = safeAuthReturnTo(location.state?.returnTo);
  const authState = { returnTo };
  const canSuspendPreferences = useCallback(() => {
    const check = queryClient.getQueryState(['demo-auth', 'me']);

    return (
      mounted.current && !operation.current && check?.status === 'success' && check.fetchStatus !== 'idle'
    );
  }, [queryClient]);
  const { suspend, resume, budgetDetails, clear: clearAccountView } = useAccountView(canSuspendPreferences);
  const discardPreferencesSuspension = useCallback(() => {
    const suspended = preferencesSuspension.current;

    if (suspended && suspended !== 'stale') {
      suspended.focus?.guard.abort();
    }

    preferencesSuspension.current = null;
  }, []);
  useLayoutEffect(() => {
    if (mode === 'login') {
      bindGuestEmail(queryClient, 'login', location.key);
      bindRegistrationLogin(queryClient, location.key);
    }

    if (registering) {
      consumeRegistrationDraft(queryClient, registration, location.key);
    }

    if (registering && navigationType === 'PUSH') {
      const frame = window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));

      return () => window.cancelAnimationFrame(frame);
    }
  }, [mode, registering, queryClient, registration, location.key, navigationType]);
  useLayoutEffect(
    () => () => {
      pendingRevocation.current?.controller.abort();
    },
    [],
  );
  useLayoutEffect(() => {
    if (mode !== 'account') {
      return;
    }

    let lastOwner = scanSession().subject;
    const unsubscribe = subscribeScanSession(() => {
      discardPreferencesSuspension();
      const owner = scanSession().subject;

      // Revalidation temporarily hides the owner. Retire the UI operation only on a real switch.
      if (!owner || owner === lastOwner) {
        return;
      }

      if (lastOwner) {
        operation.current = null;
        setBusy(false);
        setPendingAction(null);
        setError('');
        setSecurityRateLimit(null);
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
  useErrorToast(mode === 'account' ? error || (sessionError ? 'Не удалось проверить вход.' : null) : null);
  useLayoutEffect(
    () =>
      subscribeScanSession(() => {
        const owner = scanSession().subject;
        clearAccountView();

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
    [clearAccountView],
  );
  useLayoutEffect(() => {
    const confirmedAnonymous = session.isSuccess && session.data === null && !session.isFetching;

    if (confirmedAnonymous || (identity.subject && securityDraft.owner !== identity.subject)) {
      setSecurityDraft((previous) =>
        previous.owner === null &&
        !previous.currentPassword &&
        !previous.revokePassword &&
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
      clearAccountView();
    }
  }, [
    checkingSession,
    identity.subject,
    securitySection.owner,
    session.isSuccess,
    session.data,
    clearAccountView,
  ]);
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

  useLayoutEffect(() => {
    if (mode !== 'account' || operation.current) {
      return;
    }

    const pending = pendingAccountAction(queryClient, location.key, scanSession().generation);

    if (!pending) {
      return;
    }

    const token = Symbol();
    operation.current = token;
    setBusy(true);
    setPendingAction(pending.action);
    void pending.result.then(({ notice, error, generation }) => {
      if (!mounted.current || operation.current !== token) {
        return;
      }

      const current = scanSession();

      if (current.generation === generation && notice && current.subject === null) {
        navigate('/login', { replace: true, state: { sessionNotice: notice } });

        return;
      }

      operation.current = null;
      setBusy(false);
      setPendingAction(null);

      if (current.generation === pending.generation && error) {
        setError(error);
      }
    });
  }, [mode, queryClient, location.key, navigate]);

  async function secureAccount(action: AccountSecurityAction) {
    if (operation.current || !mounted.current || logoutPending) {
      return;
    }

    if (securityRateLimit && securityRateLimit.action === action && securityRateLimit.retryAt > Date.now()) {
      return;
    }

    const initial = scanSession();

    if (!initial.subject || session.data?.id !== initial.subject || securityDraft.owner !== initial.subject) {
      setError('Введите текущий пароль.');

      return;
    }

    if (securityRateLimit?.action === action) {
      setSecurityRateLimit(null);
    }

    const finish = startAccountAction(queryClient, location.key, initial.generation, action);
    const sessionNotice =
      action === 'change-password'
        ? 'Пароль изменён. Все сессии завершены — войдите с новым паролем.'
        : 'Все сессии завершены. Войдите заново.';
    let resumedNotice: string | undefined;
    let resumedError: string | undefined;
    const token = Symbol();
    operation.current = token;
    const current = () => mounted.current && operation.current === token;
    setBusy(true);
    setPendingAction(action);
    setError('');
    let completed = false;
    let leaving = false;
    try {
      if (action === 'change-password') {
        await changePassword(securityDraft.currentPassword, securityDraft.newPassword);
      } else {
        await revokeAllSessions(securityDraft.revokePassword);
      }

      completed = true;

      if (current()) {
        setSecurityDraft({ owner: null, ...emptySecurityDraft });
      }

      const invalidated =
        current() && scanSession().generation === initial.generation
          ? await invalidateConfirmedBrowserSession(queryClient)
          : false;

      if (current() && invalidated) {
        navigate('/login', {
          replace: true,
          state: { sessionNotice },
        });
        leaving = true;
      } else {
        // A late response may clear the cookie, but cannot act for a newly displayed owner.
        const sameSession = scanSession().generation === initial.generation;
        const verified = await revalidateBrowserSession(queryClient);

        if (sameSession && verified === null) {
          resumedNotice = sessionNotice;
        }

        if (current()) {
          setError('Запрос выполнен. Проверьте вход.');
        }
      }
    } catch (reason) {
      const message = completed
        ? 'Запрос выполнен. Не удалось подтвердить вход.'
        : securityErrorMessage(reason);
      resumedError = message;

      if (!completed && shouldRecheckSession(reason)) {
        try {
          await revalidateBrowserSession(queryClient);
        } catch {
          // Keep the action error while the account waits for the next session check.
        }
      }

      if (current()) {
        setError(message);

        if (reason instanceof AuthSecurityError && reason.code === 'RATE_LIMITED') {
          setSecurityRateLimit({ action, ...rateLimitWaitFromDeadline(reason.retryAt) });
        }
      }
    } finally {
      finish({ generation: scanSession().generation, notice: resumedNotice, error: resumedError });

      // Keep the account gate from replacing this transition and dropping the success notice.
      if (current() && !leaving) {
        operation.current = null;
        setBusy(false);
        setPendingAction(null);
      }
    }
  }

  async function authenticate(action: 'login' | 'register' | 'logout') {
    if (operation.current || !mounted.current || (registering && registration.read().busy)) {
      return;
    }

    if (action !== 'logout' && credentialRateLimit && credentialRateLimit.retryAt > Date.now()) {
      credentialRateLimitWait.showWaitToast();

      return;
    }

    if (action !== 'logout' && credentialRateLimit) {
      setCredentialRateLimit(null);
    }

    if (action !== 'logout') {
      const field =
        emailInput.current?.validity.typeMismatch || !normalizeAuthEmail(email)
          ? 'email'
          : !validAuthPassword(password)
            ? 'password'
            : null;
      setInvalidEmail(field === 'email');

      if (field === 'password') {
        setCheckPassword(true);
      }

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

    if (action !== 'register') {
      operation.current = token;
    }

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

    if (action === 'register') {
      registration.update({ busy: true });
      setPasswordVisible(false);
      await register();

      return;
    }

    setBusy(true);
    setPendingAction(action === 'logout' ? 'logout' : null);
    setError('');
    let expectedSubject: string | null = null;
    let failure: unknown = null;
    let failureMessage = '';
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
      failure = reason;
      failureMessage = reason instanceof Error ? reason.message : verificationError;

      if (current() && action === 'login') {
        setError(failureMessage);

        if (reason instanceof AuthRateLimitError) {
          setCredentialRateLimit(rateLimitWaitFromDeadline(reason.retryAt));
        }
      }
    }
    try {
      // Do not publish the POST payload. Even a lost/late reply may have set a server cookie.
      const verified = await revalidateBrowserSession(queryClient);

      if (!current()) {
        return;
      }

      if (failure && (action !== 'logout' || verified)) {
        setError(failureMessage);
      } else if (verified === undefined || (verified?.id ?? null) !== expectedSubject) {
        setError(verificationError);
      } else {
        setPassword('');
        setPasswordVisible(false);
        navigate(action === 'logout' ? '/login' : returnTo, { replace: true });
        leaving = true;
      }
    } catch {
      if (current()) {
        setError(action === 'logout' ? verificationError : failureMessage || verificationError);
      }
    } finally {
      if (current() && !leaving) {
        operation.current = null;
        setBusy(false);
        setPendingAction(null);
      }
    }
  }

  async function register() {
    let subject: string | undefined;
    let failure: string | undefined;
    let rateLimit: RateLimitWait | undefined;
    try {
      subject = (await submitDemoCredentials('register', email, password)).id;
    } catch (reason) {
      failure = reason instanceof Error ? reason.message : 'Не удалось создать аккаунт. Попробуйте позже.';

      if (reason instanceof AuthRateLimitError) {
        rateLimit = rateLimitWaitFromDeadline(reason.retryAt);
      }

      registration.update({ busy: true, error: failure, rateLimit });
    }
    let verified: Awaited<ReturnType<typeof revalidateBrowserSession>>;
    try {
      // The response can arrive on the agreement page. Only /me can confirm the cookie it set.
      verified = await revalidateBrowserSession(queryClient);
    } catch {
      // Keep the rejection or show that the new session could not be verified.
    }

    if (!failure && subject && verified?.id === subject && scanSession().subject === subject) {
      registration.update({ busy: false, successGeneration: scanSession().generation });
    } else {
      registration.update({
        busy: false,
        error: failure ?? 'Не удалось подтвердить вход после регистрации. Попробуйте войти.',
        rateLimit,
      });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void authenticate(mode === 'register' ? 'register' : 'login');
  }

  function logout() {
    if (operation.current || logoutPending) {
      return;
    }

    setSecuritySection({ owner: null, section: null });
    setPreferencesSection({ owner: null, open: false });
    setSecurityRateLimit(null);
    discardPreferencesSuspension();
    submittedPreferences.current = null;
    pendingRevocation.current?.controller.abort();
    pendingRevocation.current = null;
    clearAccountView();
    void authenticate('logout');
  }

  const preserveRegisterDraft = useCallback(() => {
    preserveRegistration(queryClient, registration, {
      email,
      agreementAccepted,
    });
  }, [queryClient, registration, email, agreementAccepted]);
  const preserveLoginDraft = useCallback(() => {
    rememberGuestEmail(queryClient, 'login', location.key, email);
  }, [queryClient, location.key, email]);
  useLayoutEffect(() => {
    if (mode === 'account' || !beforeAgreement) {
      return;
    }

    beforeAgreement.current = registering ? preserveRegisterDraft : preserveLoginDraft;

    return () => {
      beforeAgreement.current = null;
    };
  }, [beforeAgreement, preserveRegisterDraft, preserveLoginDraft, registering, mode]);

  const continuationMessage =
    returnTo === '/scans/new' && location.state?.returnTo === '/scans/new'
      ? mode === 'login'
        ? 'Для сканирования образов войдите в аккаунт.'
        : 'Для сканирования образов нужен аккаунт.'
      : null;
  const length = passwordLength(password);
  const passwordError = checkPassword ? length.error : '';
  const guidance = registering ? passwordGuidance(password, length) : null;
  const entryError = registering ? registrationState.error : error;
  useErrorToast(mode !== 'account' && !credentialRateLimit ? entryError : null);
  const passwordDescription =
    [passwordError ? 'auth-password-error' : null, registering ? 'auth-password-guide' : null]
      .filter(Boolean)
      .join(' ') || undefined;
  const preferencesOpen = preferencesSection.owner === identity.subject && preferencesSection.open;
  // Keep the leave dialog available even while the account gate rechecks the same session.
  const guardReportLeave =
    mode === 'account' &&
    pendingAction !== 'logout' &&
    Boolean(identity.subject) &&
    (reportEditGeneration === identity.generation || revokingGeneration === identity.generation);
  useLayoutEffect(() => {
    if (guardReportLeave) {
      return registerReportGuard?.();
    }
  }, [guardReportLeave, registerReportGuard]);
  const accountAnchorHandled = useRef(false);
  const preferenceAnchor =
    location.hash === '#report-preferences-summary' || location.hash === '#report-preferences-language';
  const focusAccountAnchor = useCallback(() => {
    if (accountAnchorHandled.current) {
      return;
    }

    const active = document.activeElement;

    if (active && active !== document.body && active.id !== 'site-content') {
      return;
    }

    const id = preferenceAnchor ? location.hash.slice(1) : 'account-ai-limits-title';
    const target = document.getElementById(id);

    if (!target || target.matches(':disabled')) {
      return;
    }

    accountAnchorHandled.current = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [location.hash, preferenceAnchor]);
  useLayoutEffect(() => {
    if (!confirmedOwner || accountAnchorHandled.current) {
      return;
    }

    if (preferenceAnchor && !preferencesOpen) {
      setPreferencesSection({ owner: confirmedOwner, open: true });
    }

    if (location.hash === '#account-ai-limits') {
      focusAccountAnchor();
    }
  }, [confirmedOwner, focusAccountAnchor, location.hash, preferenceAnchor, preferencesOpen]);
  useLayoutEffect(() => {
    if (mode !== 'account' || !preferenceAnchor || accountAnchorHandled.current) {
      return;
    }

    const cancel = () => {
      accountAnchorHandled.current = true;
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== document.getElementById('site-content')) {
        cancel();
      }
    };
    const guard = new AbortController();
    const options = { capture: true, signal: guard.signal };
    document.addEventListener('focusin', onFocus, options);
    document.addEventListener('pointerdown', cancel, options);
    document.addEventListener('keydown', cancel, options);
    window.addEventListener('blur', cancel, { signal: guard.signal });

    return () => guard.abort();
  }, [mode, preferenceAnchor]);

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

  if (registering && registrationState.successGeneration === identity.generation && identity.subject) {
    return <Navigate to={returnTo} replace />;
  }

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
          {mode === 'account' ? <WorkspaceNotifications enabled={!!confirmedOwner} /> : null}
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
                  <AccountBudgetPanel
                    key={JSON.stringify(identity)}
                    subject={session.data.id}
                    detailsRef={budgetDetails}
                  />
                </div>
                <div className="demo-auth__account-layout">
                  <section
                    className="demo-auth__panel demo-auth__account-settings"
                    aria-labelledby="account-settings-title"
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
                      onSuspendFocus={suspend}
                      onResumeFocus={resume}
                      onClearError={() => setError('')}
                      rateLimit={securityRateLimit}
                      onChange={(draft) => setSecurityDraft({ ...draft, owner: identity.subject })}
                      onSubmit={(action) => void secureAccount(action)}
                    />
                  </section>
                  <section
                    className="demo-auth__panel demo-auth__settings"
                    aria-labelledby="account-preferences-title"
                    onClickCapture={guardReportClick}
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

                          if (!confirmedOwner || pendingAction === 'logout') {
                            return;
                          }

                          setPreferencesSection((previous) => ({
                            owner: confirmedOwner,
                            open: previous.owner !== confirmedOwner || !previous.open,
                          }));
                        }}
                      >
                        <Settings2 size={21} aria-hidden="true" />
                        <span>
                          <span className="demo-auth__disclosure-title">Настройки отчётов</span>
                          {!preferencesOpen && preferencesSuspension.current !== 'stale' ? (
                            <ReportPreferencesPreview />
                          ) : null}
                        </span>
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
                          submittedEdit={submittedPreferences}
                          onLeaveRiskChange={setReportEditGeneration}
                          onExpand={() => setPreferencesSection({ owner: confirmedOwner, open: true })}
                          onAnchorReady={preferenceAnchor ? focusAccountAnchor : undefined}
                        />
                      ) : null}
                    </details>
                    {confirmedOwner ? (
                      <ChatConsentPanel
                        subject={confirmedOwner}
                        disabled={busy}
                        pendingRevocation={pendingRevocation}
                        onLeaveRiskChange={setRevokingGeneration}
                      />
                    ) : null}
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

              {continuationMessage ? (
                <p role="status" className="demo-auth__continuation">
                  {continuationMessage}
                </p>
              ) : null}

              {mode === 'login' && typeof location.state?.sessionNotice === 'string' ? (
                <p role="status" className="demo-auth__success">
                  <Check size={18} aria-hidden="true" /> {location.state.sessionNotice}
                </p>
              ) : null}
              <p aria-live="polite" className={registering && busy ? 'demo-auth__hint' : 'sr-only'}>
                {busy && !entryError ? (registering ? 'Создаём аккаунт…' : 'Входим в аккаунт…') : ''}
              </p>
              <form noValidate onSubmit={submit} aria-busy={busy}>
                <div className="demo-auth__field">
                  <EmailField
                    id="demo-auth-email"
                    label="Email"
                    ref={emailInput}
                    name="email"
                    spellCheck={false}
                    aria-invalid={invalidEmail || undefined}
                    aria-describedby={invalidEmail ? 'auth-email-error' : undefined}
                    value={email}
                    onBlur={(event) => {
                      const { value, validity } = event.currentTarget;

                      if (value && (validity.typeMismatch || !normalizeAuthEmail(value))) {
                        setInvalidEmail(true);
                      }
                    }}
                    disabled={busy && credentialSubmitFocus !== 'email'}
                    readOnly={busy && credentialSubmitFocus === 'email'}
                    onChange={(event) => {
                      const { value, validity } = event.currentTarget;
                      setEmail(value);

                      if (mode === 'login') {
                        updateLinkedEmail(queryClient, 'login', location.key, value);
                      }

                      if (registering && registrationState.error && !registrationState.busy) {
                        registration.update({ busy: false, rateLimit: registrationState.rateLimit });
                      }

                      if (!validity.typeMismatch && normalizeAuthEmail(value)) {
                        setInvalidEmail(false);
                      }
                    }}
                  />
                  {invalidEmail ? (
                    <p id="auth-email-error" role="alert" className="demo-auth__password-error">
                      {EMAIL_HINT}
                    </p>
                  ) : email ? (
                    <p
                      className="demo-auth__password-error auth-entry__email-space"
                      data-address-invalid={!normalizeAuthEmail(email) || undefined}
                      aria-hidden="true"
                    >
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
                      aria-invalid={Boolean(passwordError) || undefined}
                      required
                      value={password}
                      disabled={busy && credentialSubmitFocus !== 'password'}
                      readOnly={busy && credentialSubmitFocus === 'password'}
                      onBlur={() => {
                        if (registering && password) {
                          setCheckPassword(true);
                        }
                      }}
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        setPassword(value);

                        if (validAuthPassword(value)) {
                          setCheckPassword(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="demo-auth__password-toggle"
                      aria-label={passwordVisible ? 'Скрыть пароль' : 'Показать пароль'}
                      aria-pressed={passwordVisible}
                      aria-controls="demo-auth-password"
                      disabled={busy && !passwordVisible}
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
                  <PasswordLengthFeedback
                    id="auth-password"
                    invalid={Boolean(registering && password && length.error)}
                    error={passwordError}
                  />
                  {guidance ? (
                    <div id="auth-password-guide" className="demo-auth__password-guide">
                      <div className="demo-auth__password-guide-head">
                        <p>Рекомендации для надёжности</p>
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
                      <ul aria-label="Рекомендации для надёжного пароля">
                        {guidance.rules.map((rule) => (
                          <li key={rule.id} data-met={rule.met || undefined}>
                            <span aria-hidden="true">{rule.met ? '✓' : '○'}</span>
                            <span className="sr-only">
                              {rule.met ? 'Выполнено: ' : 'Не выполнено: '}
                            </span>{' '}
                            {rule.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
                {mode === 'register' ? (
                  <div className="demo-auth__field demo-auth__agreement">
                    <div className="demo-auth__agreement-row">
                      <input
                        id="demo-auth-agreement"
                        ref={agreementCheckbox}
                        name="agreement"
                        aria-labelledby="agreement-label"
                        type="checkbox"
                        checked={agreementAccepted}
                        disabled={busy}
                        aria-invalid={agreementError || undefined}
                        aria-describedby={agreementError ? 'auth-agreement-error' : undefined}
                        onChange={(event) => {
                          setAgreementAccepted(event.currentTarget.checked);

                          if (event.currentTarget.checked) {
                            setAgreementError(false);
                          }
                        }}
                      />
                      <span id="agreement-label" className="demo-auth__agreement-link">
                        <label htmlFor="demo-auth-agreement">Принимаю</label>{' '}
                        <AgreementLink
                          label="пользовательское соглашение"
                          onNavigate={preserveRegisterDraft}
                        />
                      </span>
                    </div>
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
                  <LockKeyhole size={18} aria-hidden="true" /> {registering ? 'Создать аккаунт' : 'Войти'}
                </Button>
              </form>
              <div className="demo-auth__entry-links">
                {mode === 'login' ? (
                  <div className="demo-auth__entry-secondary">
                    <Link
                      className="demo-auth__text-link demo-auth__reset-note"
                      to="/forgot-password"
                      state={authState}
                      onClick={(event) => {
                        if (isSameTabLinkClick(event)) {
                          rememberGuestEmail(queryClient, 'login', location.key, email, 'recovery');
                        }
                      }}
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
                    <Link
                      to="/login"
                      state={authState}
                      onClick={(event) => {
                        if (isSameTabLinkClick(event)) {
                          preserveRegistration(queryClient, registration, { email, agreementAccepted }, true);
                        }
                      }}
                    >
                      Войти
                    </Link>
                  ) : (
                    <Link
                      to="/register"
                      state={authState}
                      onClick={(event) => {
                        if (isSameTabLinkClick(event)) {
                          resumeRegistration(queryClient, location.key);
                        }
                      }}
                    >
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
