import { Skeleton } from './Skeleton';
import './workspace-loading.css';

const rows = ['first', 'second', 'third'] as const;

/**
 * Cabinet first paint: real navigation is rendered by the route as a `ScanShell`,
 * so this fallback only reserves the page geometry and exposes one status.
 */
export function WorkspaceShellLoading({ demo, history }: { demo: boolean; history: boolean }) {
  return (
    <WorkspacePanelLoading
      history={history}
      label={demo ? 'Загружаем примеры проверок…' : 'Загружаем проверки…'}
    />
  );
}

/**
 * Nested cabinet loading geometry. It sits inside the already-rendered workspace
 * shell, so it intentionally has no second header and exposes one status.
 */
export function WorkspacePanelLoading({
  label = 'Загружаем раздел…',
  history = false,
}: {
  label?: string;
  history?: boolean;
}) {
  return (
    <div
      className="workspace-loading"
      data-history={history || undefined}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="workspace-loading__status">{label}</span>
      <div className="workspace-loading__geometry" aria-hidden="true">
        <div className="workspace-loading__heading">
          <Skeleton className="workspace-loading__title" />
          <div className="workspace-loading__actions">
            <Skeleton className="workspace-loading__action" />
            <Skeleton className="workspace-loading__action workspace-loading__action--wide" />
          </div>
        </div>
        <div className="workspace-loading__tabs">
          <Skeleton className="workspace-loading__tab" />
          <Skeleton className="workspace-loading__tab" />
          <Skeleton className="workspace-loading__tab" />
        </div>
        <div className="workspace-loading__rows">
          {rows.map((row) => (
            <div className="workspace-loading__row" key={row}>
              <Skeleton className="workspace-loading__icon" />
              <div className="workspace-loading__copy">
                <Skeleton className="workspace-loading__line workspace-loading__line--name" />
                <Skeleton className="workspace-loading__line workspace-loading__line--meta" />
              </div>
              <Skeleton className="workspace-loading__badge" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
