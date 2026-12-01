import type { ReactNode } from 'react';

import { Skeleton } from '@/shared/ui';
import { DashboardPageLayout } from '@/shared/ui/DashboardShell';

interface MeetingFormPageSectionCardProps {
  /** Наполнение карточки-заглушки. */
  children: ReactNode;
}

interface MeetingFormPageSkeletonFieldProps {
  /** Дополнительные классы для вариаций ширины/высоты поля. */
  className?: string;
}

const SectionCard = ({ children }: MeetingFormPageSectionCardProps) => (
  <div className="rounded-3xl border border-border/50 bg-fill-secondary/40 p-6 shadow-sm dark:bg-card/40">
    {children}
  </div>
);

const SkeletonField = ({ className }: MeetingFormPageSkeletonFieldProps) => (
  <Skeleton className={`h-5 w-full rounded-lg bg-fill-quaternary/40 ${className ?? ''}`} />
);

/**
 * Заглушка страницы формы на время загрузки исходных данных.
 */
export const MeetingFormPageSkeleton = () => {
  return (
    <DashboardPageLayout>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-16 rounded-full bg-fill-quaternary/50" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Skeleton className="h-9 w-64 rounded-2xl bg-fill-quaternary/40" />
          <Skeleton className="h-10 w-40 rounded-2xl bg-fill-quaternary/40" />
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <SectionCard>
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32 rounded-md bg-fill-quaternary/40" />
              <Skeleton className="h-12 w-full rounded-2xl bg-fill-quaternary/30" />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-20 rounded-md bg-fill-quaternary/40" />
                <Skeleton className="h-16 w-full rounded-2xl bg-fill-quaternary/30" />
              </div>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-20 rounded-md bg-fill-quaternary/40" />
                <Skeleton className="h-16 w-full rounded-2xl bg-fill-quaternary/30" />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-20 rounded-md bg-fill-quaternary/40" />
              <Skeleton className="h-12 w-full rounded-2xl bg-fill-quaternary/30" />
            </div>
          </div>
        </SectionCard>
        <SectionCard>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-40 rounded-md bg-fill-quaternary/40" />
              <Skeleton className="h-4 w-52 rounded-md bg-fill-quaternary/30" />
            </div>
            <div className="flex flex-col gap-4">
              {[...Array(3)].map((_, index) => (
                <div key={index} className="flex items-center gap-4">
                  <Skeleton className="size-9 rounded-full border border-border/40 bg-fill-quaternary/40" />
                  <div className="flex flex-1 flex-col gap-2">
                    <SkeletonField className="w-3/4" />
                    <SkeletonField className="w-1/3" />
                  </div>
                  <Skeleton className="h-8 w-20 rounded-xl bg-fill-quaternary/40" />
                </div>
              ))}
            </div>
          </div>
        </SectionCard>
        <div className="flex flex-col items-end gap-3 sm:flex-row sm:justify-end">
          <Skeleton className="h-11 w-28 rounded-xl bg-fill-quaternary/40" />
          <Skeleton className="h-11 w-32 rounded-xl bg-fill-quaternary/40" />
        </div>
      </div>
    </DashboardPageLayout>
  );
};
