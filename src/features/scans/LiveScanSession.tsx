import { useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LockKeyhole, ScanLine } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { currentDemoUser } from '@/shared/api/auth/demoAuth';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { useSessionRecovery } from '@/shared/api/auth/useSessionRecovery';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { RouteLoading } from '@/shared/ui/RouteLoading';
import { LiveScanContext } from './liveScanContext';
import './scan-list-guest.css';

function ProtectedScanShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="scan-list-guest">
      <header className="scan-list-guest__header">
        <Link to="/" aria-label="OCI / VISION — на главную">
          <ScanLine size={20} aria-hidden="true" /> OCI / VISION
        </Link>
      </header>
      <section className="scan-list-guest__panel" aria-labelledby="scan-list-guest-title">
        <span className="scan-list-guest__icon"><LockKeyhole size={28} aria-hidden="true" /></span>
        <h1 id="scan-list-guest-title" tabIndex={-1}>{title}</h1>
        {children}
      </section>
    </main>
  );
}

export function LiveScanSession({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, '');
  const isHistory = pathname === '/scans';
  const isTimeline = pathname === '/scans/timeline';
  const isCreate = pathname === '/scans/new';
  const title = isHistory ? 'Мои проверки' : isTimeline ? 'Хронология проверок' : isCreate ? 'Новая проверка' :
    pathname === '/scans/compare' ? 'Сравнение проверок' : 'Отчёт по образу';
  const authState = { returnTo: safeAuthReturnTo(pathname) };
  const session = useQuery({
    queryKey: ['demo-auth', 'me'],
    queryFn: async ({ signal }) => {
      try {
        const user = await currentDemoUser(signal);
        if (signal.aborted) throw new Error('Проверка сессии отменена');
        transitionScanSession(user?.id ?? null, client);
        return user;
      } catch (error) {
        if (!signal.aborted) transitionScanSession(null, client, false, 'unverified');
        throw error;
      }
    },
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: 30_000,
  });
  useSessionRecovery(session.isError);
  const identity = useScanSession();
  const userId = session.data?.id;
  const scope = userId && identity.subject === userId ? (`${identity.generation}:${userId}`) : null;
  const value = useMemo(() => scope && userId ? {
    scope: ['live-scans', identity.generation, userId] as const,
    transport: createAuthorizedScanTransport({ subject: userId, currentSubject: () => {
      const current = scanSession();
      return current.generation === identity.generation ? current.subject : null;
    } }),
  } : null, [scope, userId, identity.generation]);

  if (session.isPending) return (
    <RouteLoading
      label="Проверка сессии"
      title="Проверяем сессию…"
      description="Данные скрыты до успешной проверки."
    />
  );
  if (session.isError) return (
    <ProtectedScanShell title={title}>
      <p role="alert">Не удалось проверить сессию. Данные скрыты до успешной проверки; выход из аккаунта не выполнялся.</p>
      <div className="scan-list-guest__actions">
        <button type="button" disabled={session.isFetching} onClick={() => void session.refetch({ cancelRefetch: false })}>
          {session.isFetching ? 'Проверяем сессию…' : 'Повторить проверку сессии'}
        </button>
        <Link className="scan-list-guest__primary" to="/login" state={authState}>Перейти ко входу</Link>
      </div>
    </ProtectedScanShell>
  );
  if (userId && identity.subject !== userId) return (
    <RouteLoading
      label="Подтверждение сессии"
      title="Подтверждаем сессию…"
      description="Данные скрыты до успешной проверки."
    />
  );
  if (!value) return (
    <ProtectedScanShell title={title}>
      <p role="status">Вход не выполнен или сессия истекла.</p>
      <p>
        {isHistory || isTimeline
          ? 'Войдите, чтобы увидеть историю проверок и открыть сохранённые отчёты. История доступна только владельцу аккаунта.'
          : isCreate
            ? 'Войдите, чтобы создать проверку образа. Для запуска требуется разрешение сервера.'
            : 'Войдите, чтобы открыть доступный вам отчёт. Отчёты доступны только владельцам проверок.'}
      </p>
      <div className="scan-list-guest__actions">
        <Link className="scan-list-guest__primary" to="/login" state={authState}>
          {isHistory ? 'Войти' : 'войдите'} <ArrowRight size={18} aria-hidden="true" />
        </Link>
        {isHistory ? (
          <Link to="/register" state={authState}>Создать аккаунт</Link>
        ) : (
          <Link to={isTimeline ? '/demo/scans/timeline' : '/demo/scans'}>Демо без входа</Link>
        )}
      </div>
    </ProtectedScanShell>
  );
  return <LiveScanContext.Provider key={scope} value={value}>{children}</LiveScanContext.Provider>;
}
