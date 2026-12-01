import { SegmentedTabs } from '@/shared/ui';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';
import { AdminMetricGrid, type AdminMetricGridItem } from '../../../../shared/ui/AdminMetricGrid';
import type { AdminCompanyAnalyticsPeriod } from '../../model/read-model/use-admin-company-analytics';

const ADMIN_COMPANY_ANALYTICS_PERIOD_TABS = [
  { value: 'day', label: 'День' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'all', label: 'Все время' },
] satisfies ReadonlyArray<{ value: AdminCompanyAnalyticsPeriod; label: string }>;

const AdminCompanyAnalyticsSkeleton = ({ count }: { count: number }) => {
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: count }).map((_, index) => (
          <div key={index} className="rounded-2xl p-4">
            <div className="flex h-full flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="h-4 w-20 animate-pulse rounded bg-fill-tertiary/80" />
                <div className="h-10 w-16 animate-pulse rounded-lg bg-fill-tertiary/80" />
              </div>
              <div className="space-y-2.5">
                <div className="h-3.5 w-full animate-pulse rounded bg-fill-tertiary/80" />
                <div className="h-3.5 w-4/5 animate-pulse rounded bg-fill-tertiary/80" />
                <div className="h-3.5 w-4/5 animate-pulse rounded bg-fill-tertiary/80" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface AdminCompanyAnalyticsSectionProps {
  activePeriod: AdminCompanyAnalyticsPeriod;
  analyticsCards: AdminMetricGridItem[];
  isLoading: boolean;
  meetingsErrorMessage?: string;
  onPeriodChange: (period: AdminCompanyAnalyticsPeriod) => void;
  statsErrorMessage?: string;
  supportTicketsErrorMessage?: string;
}

export const AdminCompanyAnalyticsSection = ({
  activePeriod,
  analyticsCards,
  isLoading,
  meetingsErrorMessage,
  onPeriodChange,
  statsErrorMessage,
  supportTicketsErrorMessage,
}: AdminCompanyAnalyticsSectionProps) => {
  return (
    <>
      {meetingsErrorMessage ? <AdminNotice tone="warning">{meetingsErrorMessage}</AdminNotice> : null}
      {statsErrorMessage ? (
        <AdminNotice tone="warning">
          Не удалось загрузить токеновую статистику компании. {statsErrorMessage}
        </AdminNotice>
      ) : null}
      {supportTicketsErrorMessage ? (
        <AdminNotice tone="warning">
          Не удалось загрузить обращения компании. Часть аналитики может быть неполной.
        </AdminNotice>
      ) : null}
      <SegmentedTabs
        activeValue={activePeriod}
        items={ADMIN_COMPANY_ANALYTICS_PERIOD_TABS}
        onValueChange={onPeriodChange}
      />
      {isLoading ? (
        <AdminCompanyAnalyticsSkeleton count={analyticsCards.length} />
      ) : (
        <AdminMetricGrid
          items={analyticsCards}
          className="xl:grid-cols-4"
          cardClassName="rounded-2xl bg-transparent"
        />
      )}
    </>
  );
};
