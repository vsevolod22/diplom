import { selectedFinding } from '@/features/scans/comparison/analysis';
import { ScanPairUnavailable } from '@/features/scans/comparison/reports';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import type { useCompareReports } from '../useCompareReports';

type Reports = ReturnType<typeof useCompareReports>;

function announcement({ pending, snapshots, error }: Reports, followupId: string | undefined) {
  if (pending) {
    return 'Загружаем сохранённые отчёты…';
  }

  if (!snapshots || error) {
    return '';
  }

  if (!followupId) {
    return 'Сравнение загружено.';
  }

  return selectedFinding(snapshots[0], followupId)
    ? 'Сравнение выбранной находки готово. Результат после раздела «Сборки A → B».'
    : 'Сравнение находки недоступно. Повторите сравнение.';
}

export function useComparisonFeedback(
  reports: Reports,
  { denied, sameSelection, followupId }: { denied: boolean; sameSelection: boolean; followupId?: string },
) {
  const { pending, snapshots, previousAt, error, refetch } = reports;
  const failure = denied || pending ? null : error;
  const unavailable = failure instanceof ScanPairUnavailable;
  const retry = () => void refetch();
  useErrorToast(
    failure && !unavailable
      ? previousAt
        ? 'Не удалось обновить сравнение'
        : 'Не удалось загрузить отчёты.'
      : null,
    sameSelection && !previousAt ? retry : undefined,
  );

  return {
    retry: pending ? undefined : retry,
    announcement: announcement(reports, followupId),
    showLoading: pending && !snapshots,
    unavailableMessage: unavailable ? failure.message : null,
    previousAt,
  };
}
