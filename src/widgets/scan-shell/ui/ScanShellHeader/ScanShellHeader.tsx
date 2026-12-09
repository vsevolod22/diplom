import { ScanLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { scanWorkspacePaths } from '@/features/scans/navigation';

type ScanShellHeaderProps = {
  demo: boolean;
  pathname: string;
  loggingOut: boolean;
  onLogout: () => void;
};

export function ScanShellHeader({ demo, pathname, loggingOut, onLogout }: ScanShellHeaderProps) {
  const { create: newScanPath, list: listPath } = scanWorkspacePaths(demo);
  const creating = pathname === newScanPath;

  return (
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
