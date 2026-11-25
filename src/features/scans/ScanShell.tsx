import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FlaskConical, ScanLine } from 'lucide-react';
import './scan-a1.css';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { logoutDemoUser } from '@/shared/api/auth/demoAuth';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { Alert } from '@/shared/ui/scan-primitives';

export function ScanShell({ demo, children, compact = false }: { demo: boolean; children: ReactNode; compact?: boolean }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError(false);
    try {
      await logoutDemoUser();
      const redirect = mounted.current;
      transitionScanSession(null, queryClient, true);
      if (redirect) navigate('/login');
      await queryClient.cancelQueries();
      queryClient.clear();
    } catch {
      if (mounted.current) setLogoutError(true);
    } finally {
      if (mounted.current) setLoggingOut(false);
    }
  }
  const newScanPath = demo ? '/demo/scans/new' : '/scans/new';
  const listPath = demo ? '/demo/scans' : '/scans';
  const creating = pathname === newScanPath;
  return (
    <main className={`scan-shell scan-a1 min-w-0${compact ? ' scan-shell--compact' : ''}`}>
      <header className="scan-shell__header">
        <div className="scan-shell__inner scan-shell__top">
          <Link to="/" className="scan-shell__brand" aria-label="OCI / VISION — на главную">
            <span className="scan-shell__mark" aria-hidden="true">
              <ScanLine size={19} />
            </span>
            OCI <span aria-hidden="true">/</span> VISION
          </Link>
          <nav className="scan-shell__navigation" aria-label="Разделы сканирования">
            <Link to={listPath} aria-current={creating ? undefined : pathname === listPath ? 'page' : 'location'}>
              Мои проверки
            </Link>
            <Link to={newScanPath} aria-current={creating ? 'page' : undefined}>
              Новая проверка
            </Link>
          </nav>
          <div className="scan-shell__account-links">
            {!demo ? <Link to="/demo/scans">Демо</Link> : null}
            <Link to="/account">Аккаунт</Link>
            {!demo ? <button className="scan-shell__logout" type="button" disabled={loggingOut} onClick={() => { void logout(); }}>
              {loggingOut ? 'Выходим…' : 'Выйти'}
            </button> : null}
          </div>
        </div>
      </header>
      <div className="scan-shell__stage">
        <div className="scan-shell__content">
          {demo ? (
            <div className="scan-shell__demo-note" role="note">
              <FlaskConical size={16} aria-hidden="true" />
              <p>Демо: вымышленные данные, не результат проверки вашего образа</p>
            </div>
          ) : null}
          {logoutError ? <Alert role="alert" tone="danger">Не удалось завершить сессию на сервере. Повторите выход.</Alert> : null}
          {children}
        </div>
      </div>
    </main>
  );
}

export const controlClass =
  'min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-700';
