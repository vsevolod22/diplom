import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Skeleton } from '@/shared/ui/loading/Skeleton';

export function ScanListAnnouncement({
  canAnnounce,
  pending,
  scanCount,
  showEmptyHistory,
  hasNextPage,
  imagesOnly = false,
  demo = false,
}: {
  canAnnounce: boolean;
  pending: boolean;
  scanCount: number | undefined;
  showEmptyHistory: boolean;
  hasNextPage?: boolean;
  imagesOnly?: boolean;
  demo?: boolean;
}) {
  const hasCount = scanCount !== undefined && (scanCount !== 0 || showEmptyHistory);

  if (demo && canAnnounce && !pending && hasCount) {
    return (
      <InlineStatus
        className="text-sm font-semibold"
        aria-live="polite"
        aria-label="Список проверок загружен"
      >
        {hasNextPage ? `Загружено ${scanCount}. Доступна следующая страница.` : `Всего ${scanCount}`}
      </InlineStatus>
    );
  }

  const announcement = !canAnnounce
    ? ''
    : pending
      ? scanCount !== undefined
        ? 'Загружаем страницу…'
        : 'Загружаем список…'
      : hasCount
        ? `Показано проверок${imagesOnly ? ' образов' : ''}: ${scanCount}.${hasNextPage === undefined ? '' : ` ${paginationStatus(hasNextPage)}`}`
        : '';
  const statusLabel = !canAnnounce
    ? undefined
    : pending
      ? 'Загрузка списка проверок'
      : announcement
        ? 'Список проверок загружен'
        : undefined;

  return (
    <InlineStatus className="sr-only" aria-live="polite" aria-label={statusLabel}>
      {announcement}
    </InlineStatus>
  );
}

function paginationStatus(hasNextPage: boolean) {
  return hasNextPage ? 'Доступна следующая страница.' : 'Следующих страниц нет.';
}

export function ScanListSnapshot({
  scanCount,
  hasNextPage,
  imagesOnly = false,
}: {
  scanCount: number;
  hasNextPage?: boolean;
  imagesOnly?: boolean;
}) {
  return (
    <p className="workbench-v2__snapshot scan-records-counter">
      Показано проверок{imagesOnly ? ' образов' : ''}: <strong>{scanCount}</strong>.
      {hasNextPage === undefined ? null : ` ${paginationStatus(hasNextPage)}`}
    </p>
  );
}

export function ScanListUnavailable() {
  return (
    <Alert role="status" tone="neutral">
      <strong className="block">Проверки недоступны</strong>
      <WorkbenchLink to="/demo/scans">Демо</WorkbenchLink>
    </Alert>
  );
}

export function ScanListLoading() {
  return (
    <div
      className="workbench-v2__history scan-records"
      aria-busy="true"
      aria-label="Загрузка истории проверок"
    >
      {[0, 1, 2].map((row) => (
        <div className="workbench-v2__skeleton" key={row} aria-hidden="true">
          <Skeleton className="workbench-v2__skeleton-icon" />
          <div>
            <Skeleton />
            <Skeleton />
          </div>
          <Skeleton className="workbench-v2__skeleton-badge" />
        </div>
      ))}
    </div>
  );
}

export function ScanListEmpty({ imagesOnly = false }: { imagesOnly?: boolean }) {
  return (
    <div className="workbench-v2__empty scan-records-empty">
      <img
        className="scan-records-empty__art"
        src="/art/empty-tray.svg"
        alt=""
        width={148}
        height={109}
        decoding="async"
      />
      <div>
        <h2>{imagesOnly ? 'Пока нет проверок образов' : 'Проверок пока нет'}</h2>
        {imagesOnly ? (
          <p>
            Проверки коммитов GitHub доступны в <WorkbenchLink to="/scans">общей истории</WorkbenchLink>.
          </p>
        ) : null}
      </div>
    </div>
  );
}
