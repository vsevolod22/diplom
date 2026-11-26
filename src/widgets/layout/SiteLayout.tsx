import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './site-layout.css';

function pageTitle(path: string): string {
  const pathname = path.replace(/\/+$/, '') || '/';
  const titles: Record<string, string> = {
    '/': 'Проверка контейнерных образов',
    '/login': 'Вход',
    '/forgot-password': 'Восстановление доступа',
    '/reset-password': 'Новый пароль',
    '/register': 'Регистрация',
    '/account': 'Аккаунт',
    '/scans': 'Мои проверки',
    '/scans/new': 'Новая проверка',
    '/scans/compare': 'Сравнение проверок',
    '/scans/timeline': 'Хронология проверок',
    '/demo/scans/compare': 'Демо сравнения проверок',
    '/demo/scans/timeline': 'Демо хронологии проверок',
    '/demo/scans': 'Демонстрация проверок',
    '/demo/scans/new': 'Демонстрация создания проверки',
  };
  if (titles[pathname]) return titles[pathname];
  if (/^\/demo\/scans\/[^/]+$/.test(pathname)) return 'Демонстрационный отчёт';
  if (/^\/scans\/[^/]+$/.test(pathname)) return 'Отчёт по образу';
  return 'Страница не найдена';
}

export function SiteLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const content = useRef<HTMLDivElement>(null);
  const previousPath = useRef(pathname);
  const title = pageTitle(pathname);
  const trimmed = pathname.replace(/\/+$/, '') || '/';

  useEffect(() => {
    document.title = `${title} — OCI / VISION`;
    // Route changes only: loading, session checks, query filters and streamed results must not steal focus.
    if (previousPath.current !== pathname) content.current?.focus();
    previousPath.current = pathname;
  }, [pathname, title]);

  return (
    <>
      <a
        className="site-skip-link"
        href="#site-content"
        onClick={(event) => {
          event.preventDefault();
          const root = content.current;
          const target = ['[data-page-focus]', 'main h1:not(.sr-only)', 'main h2']
            .flatMap((selector) => Array.from(root?.querySelectorAll<HTMLElement>(selector) ?? []))
            .find((candidate) => {
              if (candidate.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
              for (let node: HTMLElement | null = candidate; node; node = node.parentElement) {
                const style = getComputedStyle(node);
                if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
              }
              return true;
            }) ?? root;
          if (!target) return;
          if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
          target.focus();
        }}
      >
        Перейти к содержимому
      </a>
      <div
        id="site-content"
        ref={content}
        tabIndex={-1}
        role="region"
        aria-label={title}
        className="site-content"
      >
        {children}
      </div>
      <footer className="site-footer">
        <div>
          <strong>OCI / VISION</strong>
          <p>
            Проверка публичных образов Docker Hub. Отчёт помогает разобраться в находках, но не гарантирует
            безопасность.
          </p>
        </div>
        <nav aria-label="Навигация внизу страницы">
          <Link to="/" aria-current={trimmed === '/' ? 'page' : undefined}>Главная</Link>
          <Link to="/scans" aria-current={trimmed === '/scans' || trimmed.startsWith('/scans/') ? 'page' : undefined}>Мои проверки</Link>
          <Link to="/demo/scans" aria-current={trimmed === '/demo/scans' || trimmed.startsWith('/demo/scans/') ? 'page' : undefined}>Демо без входа</Link>
          <Link to="/account" aria-current={trimmed === '/account' ? 'page' : undefined}>Аккаунт</Link>
        </nav>
        <p>Демо содержит вымышленные данные. Реальные проверки требуют входа и разрешения сервера.</p>
      </footer>
    </>
  );
}
