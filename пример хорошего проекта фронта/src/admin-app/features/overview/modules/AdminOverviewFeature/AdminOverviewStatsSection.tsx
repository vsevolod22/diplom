import { SegmentedTabs } from '@/shared/ui';
import type { AdminOverviewStatsPeriod } from '../../model/use-admin-overview-dashboard';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';
import { AdminMetricGrid, type AdminMetricGridItem } from '../../../../shared/ui/AdminMetricGrid';

const ADMIN_OVERVIEW_PERIOD_TABS = [
  { value: 'day', label: 'День' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'all', label: 'Все время' },
] satisfies ReadonlyArray<{ value: AdminOverviewStatsPeriod; label: string }>;

interface AdminOverviewStatsSectionProps {
  activePeriod: AdminOverviewStatsPeriod;
  errorMessage?: string;
  isError: boolean;
  isFetching: boolean;
  isLoading: boolean;
  onPeriodChange: (period: AdminOverviewStatsPeriod) => void;
  stats: AdminMetricGridItem[];
}

export const AdminOverviewStatsSection = ({
  activePeriod,
  errorMessage,
  isError,
  isLoading,
  onPeriodChange,
  stats,
}: AdminOverviewStatsSectionProps) => {
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-semibold text-text-quaternary">Основные метрики</h2>
      <SegmentedTabs
        activeValue={activePeriod}
        items={ADMIN_OVERVIEW_PERIOD_TABS}
        onValueChange={onPeriodChange}
      />
      {isError ? (
        <AdminNotice tone="warning">
          Не удалось загрузить статистику.{' '}
          {errorMessage ?? 'Попробуйте повторить позже.'}
        </AdminNotice>
      ) : null}
      <AdminMetricGrid items={stats} isLoading={isLoading} />
    </section>
  );
};
