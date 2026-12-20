import type { Ref } from 'react';
import type { useScanListPages } from '@/features/scan-history';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';

const historyActionClassName = 'aria-disabled:cursor-wait aria-disabled:opacity-75';

export function ScanListErrorToast({ error, hasSnapshot }: { error: Error | null; hasSnapshot: boolean }) {
  const message =
    error instanceof ScanAccessError && error.status === 403
      ? 'Нет доступа к проверкам'
      : error
        ? hasSnapshot
          ? 'Не удалось обновить список'
          : 'Не удалось загрузить проверки'
        : null;
  useErrorToast(message);

  return null;
}

export function ScanListPagination({
  list,
  hasNextPage,
  actionRef,
  reloadRef,
}: {
  list: Pick<
    ReturnType<typeof useScanListPages>,
    'error' | 'refreshFailed' | 'pending' | 'firstPageFailed' | 'next' | 'reload'
  >;
  hasNextPage: boolean;
  actionRef: Ref<HTMLButtonElement>;
  reloadRef: Ref<HTMLButtonElement>;
}) {
  useErrorToast(list.refreshFailed ? 'Не удалось обновить активные проверки' : null);

  return (
    <div className="workbench-v2__pagination">
      <div className="workbench-v2__pagination-actions">
        {hasNextPage && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError) ? (
          <GuardedButton
            ref={actionRef}
            className={historyActionClassName}
            aria-disabled={list.pending || undefined}
            onClick={list.next}
          >
            Показать ещё
          </GuardedButton>
        ) : null}
        <GuardedButton
          ref={reloadRef}
          className={historyActionClassName}
          aria-disabled={list.pending || undefined}
          variant={list.firstPageFailed ? 'secondary' : 'ghost'}
          onClick={list.reload}
        >
          Обновить список
        </GuardedButton>
      </div>
    </div>
  );
}
