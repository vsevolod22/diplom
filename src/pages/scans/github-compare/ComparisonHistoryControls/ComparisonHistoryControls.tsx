import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import type { useComparisonHistory } from '../useComparisonHistory';

export function ComparisonHistoryControls({
  pending,
  fetching,
  error,
  retry,
  empty,
  loadMore,
  moreRef,
}: ReturnType<typeof useComparisonHistory>['controls']) {
  return (
    <>
      {pending ? <p role="status">Загружаем историю…</p> : null}
      {error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status">{error}</p>
          {retry ? (
            <GuardedButton ref={moreRef} aria-disabled={fetching || undefined} onClick={retry}>
              Повторить
            </GuardedButton>
          ) : null}
        </div>
      ) : null}
      {empty ? <p>В истории нет отчётов.</p> : null}
      {loadMore ? (
        <GuardedButton ref={moreRef} aria-disabled={fetching || undefined} onClick={loadMore}>
          Показать ещё
        </GuardedButton>
      ) : null}
    </>
  );
}
