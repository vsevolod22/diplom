import { Link } from 'react-router-dom';

export function SiteFooter({ normalizedPathname }: { normalizedPathname: string }) {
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
        <Link to="/" aria-current={normalizedPathname === '/' ? 'page' : undefined}>Главная</Link>
        <Link to="/scans" aria-current={normalizedPathname === '/scans' || normalizedPathname.startsWith('/scans/') ? 'page' : undefined}>Мои проверки</Link>
        <Link to="/demo/scans" aria-current={normalizedPathname === '/demo/scans' || normalizedPathname.startsWith('/demo/scans/') ? 'page' : undefined}>Демо без входа</Link>
        <Link to="/account" aria-current={normalizedPathname === '/account' ? 'page' : undefined}>Аккаунт</Link>
      </nav>
      <p>Демо содержит вымышленные данные. Реальные проверки требуют входа и разрешения сервера.</p>
    </footer>
  );
}
