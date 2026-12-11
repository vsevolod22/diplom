import { ScanLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { ScanNavLink } from '@/shared/ui/navigation/ScanNavLink';

type ScanShellHeaderProps = {
  demo: boolean;
  pathname: string;
  loggingOut: boolean;
  onLogout: () => void;
};

export function ScanShellHeader({ demo, pathname, loggingOut, onLogout }: ScanShellHeaderProps) {
  const { create: newScanPath, list: listPath } = scanWorkspacePaths(demo);
  const currentPath = pathname.replace(/\/+$/, '').toLowerCase();
  const githubCreate = !demo && currentPath === '/scans/github';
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
          {demo ? <span className="scan-shell__demo-badge" role="note">Демо</span> : null}
        </div>
        <nav className="scan-shell__navigation" aria-label="Разделы сканирования">
          <ScanNavLink to={listPath} aria-current={creating ? undefined : currentPath === listPath ? 'page' : 'location'}>
            {demo ? 'Примеры проверок' : 'Мои проверки'}
          </ScanNavLink>
          <ScanNavLink to={newScanPath} aria-current={githubCreate ? 'location' : creating ? 'page' : undefined}>
            Новая проверка
          </ScanNavLink>
        </nav>
        <div className="scan-shell__account-links">
          {!demo ? <Link to={scanWorkspacePaths(true).list}>Демо</Link> : null}
          <Link to="/account">Аккаунт</Link>
          {!demo ? <button className="scan-shell__logout" type="button" disabled={loggingOut} onClick={onLogout}>
            {loggingOut ? 'Выходим…' : 'Выйти'}
          </button> : null}
        </div>
      </div>
    </header>
  );
}
