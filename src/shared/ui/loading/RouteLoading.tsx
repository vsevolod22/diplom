import { createContext, useContext, type ReactNode } from 'react';
import './route-loading.css';

type RouteLoadingProps = {
  label?: string;
  title?: string;
  description?: string;
};

const RouteLoadingOverride = createContext<ReactNode>(null);

/**
 * Cabinet routes can keep their real shell and page geometry while a session
 * check is in flight. The override lives in the route layer so shared loading
 * stays independent from widgets and the router.
 */
export function RouteLoadingProvider({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return <RouteLoadingOverride.Provider value={fallback}>{children}</RouteLoadingOverride.Provider>;
}

export function RouteLoading({
  label = 'Загрузка страницы',
  title = 'Загружаем страницу…',
  description,
}: RouteLoadingProps) {
  const override = useContext(RouteLoadingOverride);

  if (override) {
    return <>{override}</>;
  }

  return (
    <main className="route-loading" aria-label={label}>
      <div className="route-loading__inner">
        <div className="route-loading__mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" focusable="false">
            <path d="M4 7V4h3m10 0h3v3M4 17v3h3m10 0h3v-3M4 12h16" />
          </svg>
        </div>
        <p className="route-loading__brand">
          OCI <span>/</span> VISION
        </p>
        <div className="route-loading__status" role="status" aria-live="polite" aria-atomic="true">
          <h1>{title}</h1>
          {description ? <p className="route-loading__description">{description}</p> : null}
        </div>
        <div className="route-loading__activity" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    </main>
  );
}
