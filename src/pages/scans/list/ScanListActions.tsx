import type { Ref } from 'react';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { useScanListPages } from '@/features/scan-history';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';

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
          <WorkbenchLink to="/account">
            Открыть аккаунт
          </WorkbenchLink>
          .
        </>
      ) : error instanceof ScanAccessError && error.status === 401 ? (
        <>
          Сессия больше не действует.{' '}
          <WorkbenchLink to="/login" state={{ returnTo: '/scans' }}>
            Войдите заново
          </WorkbenchLink>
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
        <GuardedButton
          ref={retry.ref}
          className={historyActionClassName}
          aria-disabled={pending || undefined}
          onClick={retry.onActivate}
        >
          {pending ? 'Загружаем список…' : 'Повторить загрузку'}
        </GuardedButton>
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
          <GuardedButton
            ref={actionRef}
            className={historyActionClassName}
            aria-disabled={list.pending || undefined}
            onClick={list.retryRefresh}
          >
            Повторить обновление активных проверок
          </GuardedButton>
        </Alert>
      ) : null}
      <div className="workbench-v2__pagination-actions">
        {hasNextPage && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError) ? (
          <GuardedButton
            ref={actionRef}
            className={historyActionClassName}
            aria-disabled={list.pending || undefined}
            onClick={list.next}
          >
            {list.error ? 'Повторить загрузку страницы' : 'Показать ещё'}
          </GuardedButton>
        ) : null}
        <GuardedButton
          ref={reloadRef}
          className={historyActionClassName}
          aria-disabled={list.pending || undefined}
          variant={list.firstPageFailed ? 'secondary' : 'ghost'}
          onClick={list.reload}
        >
          {list.firstPageFailed ? 'Повторить загрузку списка' : 'Обновить список'}
        </GuardedButton>
      </div>
    </div>
  );
}
