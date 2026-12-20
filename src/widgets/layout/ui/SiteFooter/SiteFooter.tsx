import { Link } from 'react-router-dom';
import { ThemeToggle } from '@/shared/ui/ThemeToggle';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';

function sectionCurrent(currentPath: string | undefined, section: string) {
  if (currentPath === section) {
    return 'page';
  }

  return currentPath?.startsWith(`${section}/`) ? 'location' : undefined;
}

export function SiteFooter({ currentPath }: { currentPath?: string }) {
  return (
    <footer className="site-footer">
      <strong>OCI / VISION</strong>
      <nav aria-label="Навигация внизу страницы">
        <Link to="/" aria-current={currentPath === '/' ? 'page' : undefined}>
          Главная
        </Link>
        <Link to="/scans" aria-current={sectionCurrent(currentPath, '/scans')}>
          Мои проверки
        </Link>
        <Link to="/demo/scans" aria-current={sectionCurrent(currentPath, '/demo/scans')}>
          Примеры проверок
        </Link>
        <Link to="/account" aria-current={currentPath === '/account' ? 'page' : undefined}>
          Аккаунт
        </Link>
        {currentPath === '/reset-password' || currentPath === '/forgot-password' ? (
          <a
            href="/agreement"
            target="_blank"
            rel="noopener noreferrer"
            aria-description="Откроется в новой вкладке"
          >
            Пользовательское соглашение
          </a>
        ) : (
          <AgreementLink label="Пользовательское соглашение" />
        )}
        {!currentPath || currentPath === '/agreement' ? <ThemeToggle /> : null}
      </nav>
    </footer>
  );
}
