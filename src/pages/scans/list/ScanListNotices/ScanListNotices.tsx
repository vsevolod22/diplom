import { Box } from 'lucide-react';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { Alert } from '@/shared/ui/feedback/Alert';

export function ScanListAnnouncement({
  canAnnounce,
  pending,
  scanCount,
  showEmptyHistory,
}: {
  canAnnounce: boolean;
  pending: boolean;
  scanCount: number | undefined;
  showEmptyHistory: boolean;
}) {
  return (
    <InlineStatus
      className="sr-only"
      aria-live="polite"
      aria-label="Загрузка списка проверок"
    >
      {canAnnounce
        ? pending
          ? scanCount !== undefined
            ? 'Загружаем страницу…'
            : 'Загружаем список…'
          : scanCount !== undefined && (scanCount !== 0 || showEmptyHistory)
            ? `Загружено проверок: ${scanCount}.`
            : ''
        : ''}
    </InlineStatus>
  );
}

export function ScanListSnapshot({
  scanCount,
  pending,
  refreshPending,
}: {
  scanCount: number;
  pending: boolean;
  refreshPending: boolean;
}) {
  return (
    <p className="workbench-v2__snapshot">
      {scanCount === 0 ? (
        'Обновляем список…'
      ) : (
        <>
          Загружено проверок: <strong>{scanCount}</strong>.
          {pending ? ' Загружаем страницу…' : refreshPending ? ' Обновляем активные проверки…' : ''}
        </>
      )}
    </p>
  );
}

export function ScanListUnavailable() {
  return (
    <Alert role="status" tone="neutral">
      <strong className="block">Список недоступен без подтверждённой сессии.</strong>
      <WorkbenchLink to="/demo/scans">
        Посмотреть вымышленные записи
      </WorkbenchLink>
    </Alert>
  );
}

export function ScanListLoading({ retrying }: { retrying: boolean }) {
  return (
    <div className="workbench-v2__history" aria-busy="true" aria-label="Загрузка истории проверок">
      {retrying ? null : <p className="workbench-v2__loading-label">Загружаем список…</p>}
      {[0, 1, 2].map((row) => (
        <div className="workbench-v2__skeleton" key={row} aria-hidden="true">
          <span className="workbench-v2__skeleton-icon" />
          <div>
            <span />
            <span />
          </div>
          <span className="workbench-v2__skeleton-badge" />
        </div>
      ))}
    </div>
  );
}

export function ScanListEmpty({ showCreateHint }: { showCreateHint: boolean }) {
  return (
    <div className="workbench-v2__empty">
      <span className="workbench-v2__empty-icon">
        <Box size={28} aria-hidden="true" />
      </span>
      <h2>Проверок пока нет</h2>
      <p>
        {showCreateHint
          ? 'Выберите «Новая проверка», чтобы указать образ.'
          : 'Здесь появятся отчёты по вашим образам.'}
      </p>
    </div>
  );
}
