import { Link } from 'react-router-dom';

function sectionCurrent(currentPath: string | undefined, section: string) {
  if (currentPath === section) return 'page';
  return currentPath?.startsWith(`${section}/`) ? 'location' : undefined;
}

export function SiteFooter({ currentPath }: { currentPath?: string }) {
  return (
    <footer className="site-footer">
      <div>
        <strong>OCI / VISION</strong>
        <p>
          Проверка публичных образов Docker Hub. Отчёт помогает разобраться в находках, но не гарантирует
          безопасность.
        </p>
      </div>
      <nav aria-label="Навигация внизу страницы">
        <Link to="/" aria-current={currentPath === '/' ? 'page' : undefined}>
          Главная
        </Link>
        <Link to="/scans" aria-current={sectionCurrent(currentPath, '/scans')}>
          Мои проверки
        </Link>
        <Link to="/demo/scans" aria-current={sectionCurrent(currentPath, '/demo/scans')}>
          Демо без входа
        </Link>
        <Link to="/account" aria-current={currentPath === '/account' ? 'page' : undefined}>
          Аккаунт
        </Link>
      </nav>
      <p>Демо содержит вымышленные данные. Реальные проверки требуют входа и разрешения сервера.</p>
    </footer>
  );
}
