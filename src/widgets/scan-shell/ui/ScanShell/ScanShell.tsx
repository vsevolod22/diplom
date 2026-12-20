import { useEffect, useRef, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import '@/features/scans/scan-a1.css';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { isLogoutPending, logoutDemoUser } from '@/shared/api/auth/demoAuth';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { useLogoutPending } from '@/shared/api/auth/useLogoutPending';
import { ScanShellHeader } from '../ScanShellHeader/ScanShellHeader';

type ScanShellProps = { demo: boolean; children: ReactNode; compact?: boolean };

export function ScanShell({ embedded = false, ...props }: ScanShellProps & { embedded?: boolean }) {
  return embedded ? props.children : <ScanShellFrame {...props} />;
}

function ScanShellFrame({ demo, children, compact = false }: ScanShellProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const loggingOut = useLogoutPending();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);
  async function logout() {
    if (isLogoutPending()) {
      return;
    }

    const { generation } = scanSession();
    toast.dismiss('scan-logout');
    try {
      await logoutDemoUser();

      if (scanSession().generation !== generation) {
        return;
      }

      const redirect = mounted.current;
      transitionScanSession(null, queryClient, true);
      const loggedOutGeneration = scanSession().generation;

      if (redirect) {
        navigate('/login');
      }

      await queryClient.cancelQueries();

      if (scanSession().generation === loggedOutGeneration) {
        queryClient.clear();
      }
    } catch {
      if (scanSession().generation === generation) {
        toast.error('Не удалось выйти. Повторите попытку.', { id: 'scan-logout', closeButton: true });
      }
    }
  }

  return (
    <main
      className={`scan-shell scan-a1 min-w-0${demo ? '' : ' scan-shell--live'}${compact ? ' scan-shell--compact' : ''}`}
    >
      <ScanShellHeader
        demo={demo}
        pathname={pathname}
        loggingOut={loggingOut}
        onLogout={() => {
          void logout();
        }}
      />
      <div className="scan-shell__stage">
        <div className="scan-shell__content">{children}</div>
      </div>
    </main>
  );
}
