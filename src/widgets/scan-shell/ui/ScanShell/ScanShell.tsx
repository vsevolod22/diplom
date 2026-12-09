import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import '@/features/scans/scan-a1.css';
import { useLocation, useNavigate } from 'react-router-dom';
import { logoutDemoUser } from '@/shared/api/auth/demoAuth';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { Alert } from '@/shared/ui/feedback/Alert';
import { ScanShellHeader } from '../ScanShellHeader/ScanShellHeader';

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
  return (
    <main className={`scan-shell scan-a1 min-w-0${compact ? ' scan-shell--compact' : ''}`}>
      <ScanShellHeader demo={demo} pathname={pathname} loggingOut={loggingOut} onLogout={() => { void logout(); }} />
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
