import { ArrowRight, RefreshCw, ScanLine } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './page-load-failure.css';

export function PageLoadFailure() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '') || '/';
  const showHistory = path === '/' || path.startsWith('/scans/');
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // Let route-level focus settle first. Leave focus alone if the user moved to a footer link.
    const frame = requestAnimationFrame(() => {
      const heading = title.current;
      const active = document.activeElement;

      if (heading && (active === document.body || active?.contains(heading))) {
        heading.focus();
      }
    });

    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <main className="page-load-failure" aria-labelledby="route-error-title">
      <div className="page-load-failure__panel">
        <div className="page-load-failure__copy">
          <div className="page-load-failure__brand" aria-hidden="true">
            <span className="page-load-failure__mark">
              <ScanLine size={20} />
            </span>
            OCI / VISION
          </div>
          <h1 id="route-error-title" ref={title} tabIndex={-1}>
            Страница не загрузилась
          </h1>
          <div className="page-load-failure__actions">
            <button type="button" onClick={() => window.location.reload()}>
              <RefreshCw size={17} aria-hidden="true" />
              Обновить страницу
            </button>
            <Link to={showHistory ? '/scans' : '/'}>
              {showHistory ? 'Мои проверки' : 'На главную'}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="page-load-failure__art" aria-hidden="true">
          <svg width="360" height="264" viewBox="0 0 360 264" fill="none" focusable="false">
            <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              <path d="M84 213H54v-30m252 0v30h-30M54 81V51h30m192 0h30v30" opacity=".52" />
              <path d="M100 149v19l80 43 80-43v-19M100 168l80 43v-18" opacity=".38" />
              <path d="M100 125v21l80 44 80-44v-21m-80 65v-24" opacity=".6" />
              <path d="m180 61 80 43v22l-80 44-80-44v-22l80-43Z" fill="#211e33" />
              <path d="m100 104 80 44 80-44m-80 44v22m-40-88 80 44m0-44-80 44" opacity=".72" />
            </g>
            <g className="page-load-failure__signal" stroke="currentColor" strokeLinecap="round">
              <path d="M50 132h95m70 0h95" strokeDasharray="3 5" opacity=".76" />
              <circle cx="180" cy="132" r="22" fill="#14171d" strokeWidth="1.5" />
              <path d="M180 122v11m0 7h.01" strokeWidth="2.5" />
            </g>
          </svg>
        </div>
      </div>
    </main>
  );
}
