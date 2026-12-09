import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { SiteFooter } from './ui/SiteFooter/SiteFooter';
import './site-layout.css';

function pageTitle(pathname: string): string | undefined {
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
  return undefined;
}

export function SiteLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const content = useRef<HTMLDivElement>(null);
  const previousPath = useRef(pathname);
  const normalizedPathname = pathname.replace(/\/+$/, '') || '/';
  const matchedTitle = pageTitle(normalizedPathname);
  const title = matchedTitle ?? 'Страница не найдена';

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
      <SiteFooter currentPath={matchedTitle === undefined ? undefined : normalizedPathname} />
    </>
  );
}
