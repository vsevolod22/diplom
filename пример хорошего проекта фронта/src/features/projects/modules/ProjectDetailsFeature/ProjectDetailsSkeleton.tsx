import { MeetingsCard } from '@/features/meetings';
import { Skeleton } from '@/shared/ui';
import { DashboardPageLayout } from '@/shared/ui/DashboardShell';
import { useTranslation } from 'react-i18next';

/**
 * Показывает skeleton страницы деталей проекта во время загрузки.
 */
export const ProjectDetailsSkeleton = () => {
  const { t } = useTranslation('project');

  return (
    <DashboardPageLayout className="w-full gap-10">
      <div className="flex flex-col gap-4 md:gap-5">
        <Skeleton className="h-6 w-24 rounded-full" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-3/5 max-w-[400px]" />
          <Skeleton className="h-5 w-40" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-2/3" />
          </div>
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-9 w-32 rounded-lg" />
            <Skeleton className="h-9 w-32 rounded-lg" />
          </div>
        </div>
      </div>
      <MeetingsCard
        data={[]}
        isLoading
        optionalColumns={['actions']}
        cardTitle={t('details.meetings_title')}
        stripedRows={false}
      />
    </DashboardPageLayout>
  );
};
