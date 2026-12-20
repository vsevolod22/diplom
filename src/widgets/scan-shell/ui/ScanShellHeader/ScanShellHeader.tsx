import { CircleUserRound, ListChecks, LogOut, Plus, ScanLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { WorkspaceNotifications } from '@/features/scan-notifications/WorkspaceNotifications/WorkspaceNotifications';
import { useHistoryReturnPath } from '@/features/scan-history';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { ScanNavLink } from '@/shared/ui/navigation/ScanNavLink';
import './ScanShellHeader.css';

type ScanShellHeaderProps = {
  demo: boolean;
  pathname: string;
  loggingOut: boolean;
  onLogout: () => void;
};

export function ScanShellHeader({ demo, pathname, loggingOut, onLogout }: ScanShellHeaderProps) {
  const { create: newScanPath, list: listPath } = scanWorkspacePaths(demo);
  const historyPath = useHistoryReturnPath(demo);
  const currentPath = pathname.replace(/\/+$/, '').toLowerCase();
  const githubCreate = !demo && currentPath === '/scans/github';
  const githubWorkspace = !demo && (githubCreate || currentPath.startsWith('/scans/github/'));
  const creating = currentPath === newScanPath || githubCreate;

  return (
    <header className="scan-shell__header">
      <div className="scan-shell__inner scan-shell__top">
        <div className="scan-shell__identity">
          <Link to="/" className="scan-shell__brand" aria-label="OCI / VISION — на главную">
            <span className="scan-shell__mark" aria-hidden="true">
              <ScanLine size={19} />
            </span>
            OCI <span aria-hidden="true">/</span> VISION
          </Link>
          {demo ? (
            <span className="scan-shell__demo-badge" role="note">
              Демо
            </span>
          ) : null}
        </div>
        <nav className="scan-shell__navigation" aria-label="Разделы сканирования">
          <ScanNavLink
            to={historyPath}
            aria-current={creating ? undefined : currentPath === listPath ? 'page' : 'location'}
          >
            <ListChecks className="scan-shell__nav-icon" size={16} strokeWidth={1.8} aria-hidden="true" />
            {demo ? 'Примеры проверок' : 'Мои проверки'}
          </ScanNavLink>
          <ScanNavLink
            to={githubWorkspace ? '/scans/github' : newScanPath}
            aria-current={creating ? 'page' : undefined}
          >
            <Plus className="scan-shell__nav-icon" size={16} strokeWidth={1.8} aria-hidden="true" />
            Новая проверка
          </ScanNavLink>
        </nav>
        <div className="scan-shell__account-links">
          {!demo ? <WorkspaceNotifications /> : null}
          <ThemeToggle />
          {demo ? (
            <Link to={scanWorkspacePaths(false).list}>Выйти из демо</Link>
          ) : (
            <Link to={scanWorkspacePaths(true).list}>Демо</Link>
          )}
          <Link to="/account" aria-label="Аккаунт">
            <CircleUserRound
              className="scan-shell__account-icon"
              size={16}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Аккаунт</span>
          </Link>
          {!demo ? (
            <button className="scan-shell__logout" type="button" disabled={loggingOut} onClick={onLogout}>
              <LogOut className="scan-shell__account-icon" size={14} strokeWidth={1.8} aria-hidden="true" />
              <span>{loggingOut ? 'Выходим…' : 'Выйти'}</span>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
