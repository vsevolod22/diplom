import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { SiteFooter } from './ui/SiteFooter/SiteFooter';
import './site-layout.css';

function pageTitle(pathname: string): string | undefined {
  const titles: Record<string, string> = {
    '/': 'Проверка контейнерных образов',
    '/login': 'Вход',
    '/agreement': 'Пользовательское соглашение',
    '/forgot-password': 'Восстановление доступа',
    '/reset-password': 'Новый пароль',
    '/register': 'Регистрация',
    '/account': 'Аккаунт',
    '/scans': 'Мои проверки',
    '/scans/new': 'Новая проверка',
    '/scans/compare': 'Сравнение проверок',
    '/scans/timeline': 'Хронология проверок',
    '/demo': 'Примеры проверок',
    '/demo/scans/compare': 'Демо сравнения проверок',
    '/demo/scans/timeline': 'Демо хронологии проверок',
    '/demo/scans': 'Примеры проверок',
    '/demo/scans/new': 'Демонстрация создания проверки',
  };
  if (titles[pathname]) return titles[pathname];
  if (/^\/scans\/github(?:\/[^/]+)?$/.test(pathname)) {
    if (import.meta.env.VITE_GITHUB_SCAN_ENABLED !== 'true') return undefined;
    if (pathname === '/scans/github/compare') return 'Сравнение коммитов GitHub';
    return pathname === '/scans/github' ? 'Проверки GitHub' : 'Отчёт по коммиту GitHub';
  }
  if (/^\/demo\/scans\/[^/]+$/.test(pathname)) return 'Демонстрационный отчёт';
  if (/^\/scans\/[^/]+$/.test(pathname)) return 'Отчёт по образу';
  return undefined;
}

export function SiteLayout({ children, focusKey }: { children: ReactNode; focusKey?: string }) {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const content = useRef<HTMLDivElement>(null);
  const route = focusKey ?? pathname;
  const previousRoute = useRef(route);
  const normalizedPathname = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const matchedTitle = pageTitle(normalizedPathname);
  const title = matchedTitle ?? 'Страница не найдена';

  useEffect(() => {
    document.title = `${title} — OCI / VISION`;
    // Focus stays put for navigation inside one workspace, query changes and streamed results.
    if (previousRoute.current === route) return;
    previousRoute.current = route;
    content.current?.focus();
    // Start new home visits at the top; history traversal and fragment links keep their own scroll behavior.
    if (pathname === '/' && !hash && navigationType === 'PUSH') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname, hash, navigationType, title, route]);

  return (
    <div className="site-frame">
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
        role="group"
        aria-description={title}
        className="site-content"
      >
        {children}
      </div>
      <SiteFooter currentPath={matchedTitle === undefined ? undefined : normalizedPathname} />
    </div>
  );
}
