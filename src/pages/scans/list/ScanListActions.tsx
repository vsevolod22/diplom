import type { Ref } from 'react';
import { Link } from 'react-router-dom';
import { HistoryAction, type useScanListPages } from '@/features/scan-history';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';
import { Alert } from '@/shared/ui/scan-primitives';

const historyActionClassName = 'aria-disabled:cursor-wait aria-disabled:opacity-75';

export function ScanListErrorNotice({
  error,
  scanCount,
  pending,
  retry,
}: {
  error: Error | null;
  scanCount: number | undefined;
  pending: boolean;
  retry: { ref: Ref<HTMLButtonElement>; onActivate: () => void } | undefined;
}) {
  return (
    <Alert role={error ? 'alert' : undefined} tone={error ? 'danger' : 'neutral'}>
      {error instanceof ScanAccessError && error.status === 403 ? (
        <>
          Проверки пока недоступны этому аккаунту. Вход выполнен, но запуск и история закрыты.{' '}
          <Link to="/account" className="workbench-v2__text-link">
            Открыть аккаунт
          </Link>
          .
        </>
      ) : error instanceof ScanAccessError && error.status === 401 ? (
        <>
          Сессия больше не действует.{' '}
          <Link to="/login" state={{ returnTo: '/scans' }} className="workbench-v2__text-link">
            Войдите заново
          </Link>
          .
        </>
      ) : error instanceof ScanListIdentityError ? (
        error.message
      ) : scanCount === 0 ? (
        'Не удалось обновить список. Текущее состояние истории неизвестно.'
      ) : scanCount !== undefined ? (
        'Новые данные не загружены. Показаны последние полученные проверки.'
      ) : error ? (
        'Не удалось загрузить проверки. Список пока неизвестен.'
      ) : null}
      {retry ? (
        <HistoryAction
          ref={retry.ref}
          className={historyActionClassName}
          pending={pending}
          onActivate={retry.onActivate}
        >
          {pending ? 'Загружаем список…' : 'Повторить загрузку'}
        </HistoryAction>
      ) : null}
    </Alert>
  );
}

export function ScanListPagination({
  list,
  hasNextPage,
  actionRef,
  reloadRef,
}: {
  list: Pick<
    ReturnType<typeof useScanListPages>,
    'error' | 'refreshError' | 'pending' | 'firstPageFailed' | 'retryRefresh' | 'next' | 'reload'
  >;
  hasNextPage: boolean;
  actionRef: Ref<HTMLButtonElement>;
  reloadRef: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="workbench-v2__pagination">
      {list.refreshError ? (
        <Alert role="alert" tone="warning">
          Не удалось обновить активные проверки. Показаны последние полученные данные; автообновление
          приостановлено.
          <HistoryAction
            ref={actionRef}
            className={historyActionClassName}
            pending={list.pending}
            onActivate={list.retryRefresh}
          >
            Повторить обновление активных проверок
          </HistoryAction>
        </Alert>
      ) : null}
      <div className="workbench-v2__pagination-actions">
        {hasNextPage && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError) ? (
          <HistoryAction
            ref={actionRef}
            className={historyActionClassName}
            pending={list.pending}
            onActivate={list.next}
          >
            {list.error ? 'Повторить загрузку страницы' : 'Показать ещё'}
          </HistoryAction>
        ) : null}
        <HistoryAction
          ref={reloadRef}
          className={historyActionClassName}
          pending={list.pending}
          variant={list.firstPageFailed ? 'secondary' : 'ghost'}
          onActivate={list.reload}
        >
          {list.firstPageFailed ? 'Повторить загрузку списка' : 'Обновить список'}
        </HistoryAction>
      </div>
    </div>
  );
}
