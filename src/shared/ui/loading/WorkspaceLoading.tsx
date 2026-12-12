import { Skeleton } from './Skeleton';
import './workspace-loading.css';

const rows = ['first', 'second', 'third'] as const;

/**
 * Standalone cabinet fallback: static header and first-block geometry while the
 * real workspace chunk resolves. No invented data, counts or progress.
 */
export function WorkspaceShellLoading({ demo, history }: { demo: boolean; history: boolean }) {
  return (
    <div className="workspace-shell" data-history={history || undefined} aria-busy="true">
      <header className="workspace-shell__header" aria-hidden="true">
        <div className="workspace-shell__top">
          <div className="workspace-shell__identity">
            <Skeleton className="workspace-shell__mark" />
            <Skeleton className="workspace-shell__brand" />
            {demo ? <Skeleton className="workspace-shell__badge" /> : null}
          </div>
          <div className="workspace-shell__tabs">
            <Skeleton className="workspace-shell__tab" />
            <Skeleton className="workspace-shell__tab" />
          </div>
          <div className="workspace-shell__account">
            <Skeleton className="workspace-shell__account-item" />
            {demo ? null : (
              <Skeleton className="workspace-shell__account-item workspace-shell__account-item--wide" />
            )}
          </div>
        </div>
      </header>
      <div className="workspace-shell__stage">
        <div className="workspace-shell__content">
          <WorkspacePanelLoading label="Загружаем проверки…" />
        </div>
      </div>
    </div>
  );
}

/**
 * Nested cabinet loading geometry. It sits inside the already-rendered workspace
 * shell, so it intentionally has no second header and exposes one status.
 */
export function WorkspacePanelLoading({ label = 'Загружаем раздел…' }: { label?: string }) {
  return (
    <div className="workspace-loading" role="status" aria-live="polite" aria-atomic="true">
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
