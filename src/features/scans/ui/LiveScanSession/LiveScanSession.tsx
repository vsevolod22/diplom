import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import {
  BROWSER_SESSION_QUERY_KEY,
  readBrowserSession,
  requestBrowserSessionCheck,
} from '@/shared/api/auth/readBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { useSessionRecovery } from '@/shared/api/auth/useSessionRecovery';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { RouteLoading } from '@/shared/ui/loading/RouteLoading';
import { LiveScanContext } from '../../liveScanContext';

export function LiveScanSession({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { pathname, search, hash } = useLocation();
  const previousPath = useRef(pathname);
  const session = useQuery({
    queryKey: BROWSER_SESSION_QUERY_KEY,
    queryFn: ({ signal }) => readBrowserSession(client, signal),
    retry: 1,
    retryDelay: 350,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: 30_000,
  });
  const sessionUnavailable = session.isError || (session.isPending && session.errorUpdateCount > 0);
  useSessionRecovery(session.isError);
  useErrorToast(sessionUnavailable ? 'Не удалось проверить сессию' : null);
  const identity = useScanSession();
  useEffect(() => {
    // The workspace keeps this guard mounted between tabs. Preserve the session check on path changes.
    if (previousPath.current === pathname) {
      return;
    }

    previousPath.current = pathname;
    void requestBrowserSessionCheck(client);
  }, [client, pathname]);
  const userId = session.data?.id;
  const scope = userId && identity.subject === userId ? `${identity.generation}:${userId}` : null;
  const value = useMemo(
    () =>
      scope && userId
        ? {
            scope: ['live-scans', identity.generation, userId] as const,
            transport: createAuthorizedScanTransport({
              subject: userId,
              currentSubject: () => {
                const current = scanSession();

                return current.generation === identity.generation ? current.subject : null;
              },
              onUnauthorized: () => void requestBrowserSessionCheck(client),
            }),
          }
        : null,
    [client, scope, userId, identity.generation],
  );

  if (sessionUnavailable) {
    return (
      <main className="route-message" aria-label="Проверки">
        <h1>Проверки</h1>
        <p>Не удалось проверить сессию. Проверьте её снова или откройте примеры проверок.</p>
        <nav aria-label="Действия при недоступности сессии">
          <GuardedButton
            aria-disabled={session.isFetching || undefined}
            onClick={() => void requestBrowserSessionCheck(client)}
          >
            {session.isFetching ? 'Проверяем сессию…' : 'Проверить сессию снова'}
          </GuardedButton>
          <Link to="/demo/scans">Открыть демо</Link>
        </nav>
      </main>
    );
  }

  // An old anonymous cache entry is not authoritative while the current session read is pending.
  if (!value && (session.isPending || session.isFetching || session.isPaused || userId)) {
    return <RouteLoading />;
  }

  if (!value) {
    const target = safeAuthReturnTo(`${pathname}${search}${hash}`);
    const returnTo = target === '/account' ? safeAuthReturnTo(pathname.replace(/\/+$/, '')) : target;

    return <Navigate to="/login" replace state={{ returnTo }} />;
  }

  return (
    <LiveScanContext.Provider key={scope} value={value}>
      {children}
    </LiveScanContext.Provider>
  );
}
