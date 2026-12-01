import { Skeleton } from '@/shared/ui';
import { ProjectFormSkeleton } from '../../../ui/ProjectFormSkeleton';

const NAV_ITEMS = Array.from({ length: 3 });

/**
 * Полноценный скелетон модалки настроек проекта.
 */
export const ProjectSettingsSkeleton = () => {
  return (
    <div className="flex h-full flex-col" aria-hidden="true">
      <div className="px-4 py-8 md:px-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="mt-2 h-4 w-40" />
      </div>

      <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
        <div className="hidden w-48 flex-col gap-3 px-4 py-3 md:flex">
          {NAV_ITEMS.map((_, index) => (
            <Skeleton key={`nav-${index}`} className="h-5 w-32" />
          ))}
          <Skeleton className="h-5 w-24" />
        </div>

        <div className="flex flex-1 ">
          <div className="flex items-center justify-between gap-3 border-b border-fill-quaternary px-0 sm:px-4 py-3 md:hidden">
            <div className="flex gap-3">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-20" />
            </div>
            <Skeleton className="h-5 w-16" />
          </div>

          <div className="px-4 pb-2 text-xs font-medium text-text-secondary md:px-8">
            <Skeleton className="h-4 w-56" />
          </div>

          <div className="flex-1 overflow-y-auto p-4 md:p-8 md:pt-4">
            <ProjectFormSkeleton />
          </div>
        </div>
      </div>

      <div className="border-t border-fill-quaternary px-4 py-4 md:px-8">
        <div className="flex justify-end gap-3">
          <Skeleton className="h-11 w-28" />
          <Skeleton className="h-11 w-32" />
        </div>
      </div>
    </div>
  );
};
