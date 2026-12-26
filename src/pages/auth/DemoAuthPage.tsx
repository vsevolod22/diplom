import { useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ScanLine } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { WorkspaceNotifications } from '@/features/scan-notifications/WorkspaceNotifications/WorkspaceNotifications';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import { BROWSER_SESSION_QUERY_KEY, readBrowserSession } from '@/shared/api/auth/readBrowserSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { useSessionRecovery } from '@/shared/api/auth/useSessionRecovery';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { authenticate } from './authActions';
import { registrationFlow } from './registrationFlow';
import { useAccountDraftReset, useAccountDrafts, useAccountTransitions } from './useAccountDrafts';
import { useAccountReports } from './useAccountReports';
import { useAccountSecurity } from './useAccountSecurity';
import { useAuthOperation, type AuthMode } from './useAuthOperation';
import { useCredentialForm } from './useCredentialForm';
import { useEntryHistory, useEntryLinks } from './useEntryNavigation';
import { PrivateAccount } from './ui/PrivateAccount/PrivateAccount';
import { AccountSessionPending } from './ui/AccountSessionPending/AccountSessionPending';
import { AuthEntry } from './ui/AuthEntry/AuthEntry';
import './demo-auth.css';
import './auth-entry.css';

export function DemoAuthPage({ mode }: { mode: AuthMode }) {
  const location = useLocation();

  // Route/mode changes retire the old form even when React would reuse its component.
  return <AuthPageScope key={JSON.stringify([mode, location.key])} mode={mode} />;
}

function AuthPageScope({ mode }: { mode: AuthMode }) {
  const account = mode === 'account';
  const location = useLocation();
  const navigationType = useNavigationType();
  const queryClient = useQueryClient();
  const [registration] = useState(() => registrationFlow(queryClient, location.key));
  const registrationState = useSyncExternalStore(registration.subscribe, registration.read);
  const entry = { mode, queryClient, entryKey: location.key, registration };
  const operation = useAuthOperation(mode, registrationState.busy);
  const { busy, pendingAction, error, setError } = operation;
  const form = useCredentialForm({ ...entry, registrationState, busy, setError });
  const navigate = useNavigate();
  const returnTo = safeAuthReturnTo(location.state?.returnTo);
  const authState = { returnTo };
  const drafts = useAccountDrafts(queryClient, operation.available);

  useEntryHistory(entry, navigationType);
  useAccountTransitions(mode, operation, drafts);
  const session = useQuery({
    queryKey: BROWSER_SESSION_QUERY_KEY,
    queryFn: ({ signal }) => readBrowserSession(queryClient, signal),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: 'always',
    refetchInterval: account ? 30_000 : false,
  });
  useSessionRecovery(account && session.isError);
  const identity = useScanSession();
  const checkingSession = session.isPending || session.isFetching || session.isPaused;
  const confirmedOwner =
    account && !checkingSession && session.isSuccess && session.data?.id === identity.subject
      ? identity.subject
      : null;
  const sessionError = account && !busy && !checkingSession && session.isError;
  useErrorToast(account ? error || (sessionError ? 'Не удалось проверить вход.' : null) : null);
  useAccountDraftReset(drafts, session, identity.subject, checkingSession);
  const security = useAccountSecurity(
    mode,
    {
      queryClient,
      entryKey: location.key,
      navigate,
      operation,
      owner: confirmedOwner,
      security: drafts.security,
    },
    drafts.view,
  );
  const links = useEntryLinks(entry, form.fields.email.value, form.fields.agreement.accepted);
  const entryError = mode === 'register' ? registrationState.error : error;
  useErrorToast(!account && !form.rateLimit ? entryError : null);
  const reports = useAccountReports(drafts.reports, {
    account,
    hash: location.hash,
    identity,
    confirmedOwner,
    pendingAction,
  });

  const actions = { queryClient, operation, registration, submission: form.submission, navigate, returnTo };
  function logout() {
    if (operation.claimed() || operation.logoutPending) {
      return;
    }

    drafts.prepareLogout();
    void authenticate('logout', actions);
  }

  if (account && !checkingSession && session.isSuccess && session.data === null && !busy && !error) {
    return <Navigate to="/login" replace state={authState} />;
  }

  if (
    mode === 'register' &&
    registrationState.successGeneration === identity.generation &&
    identity.subject
  ) {
    return <Navigate to={returnTo} replace />;
  }

  return (
    <main className={account ? 'demo-auth demo-auth--account' : 'demo-auth demo-auth--entry'}>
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
          {account ? <WorkspaceNotifications enabled={!!confirmedOwner} /> : null}
          <Link to={account ? '/scans' : '/'} className="demo-auth__back">
            <ArrowLeft size={17} aria-hidden="true" /> {account ? 'Мои проверки' : 'На главную'}
          </Link>
        </header>
        {account ? (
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
              <PrivateAccount
                user={session.data}
                sessionKey={JSON.stringify(identity)}
                busy={busy}
                pendingAction={pendingAction}
                budgetDetails={drafts.view.budgetDetails}
                security={security}
                reports={reports}
                onLogout={logout}
              />
            ) : !busy ? (
              <Link className="demo-auth__text-link" to="/login" state={authState}>
                Войти
              </Link>
            ) : null}
          </div>
        ) : (
          <AuthEntry
            mode={mode}
            fields={form.fields}
            busy={busy}
            error={entryError}
            continueScan={returnTo === '/scans/new' && location.state?.returnTo === '/scans/new'}
            sessionNotice={location.state?.sessionNotice}
            authState={authState}
            links={links}
            onSubmit={() => void authenticate(mode, actions)}
          />
        )}
      </div>
    </main>
  );
}
