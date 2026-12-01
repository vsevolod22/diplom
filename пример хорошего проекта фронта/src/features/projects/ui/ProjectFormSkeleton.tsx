import { Skeleton } from '@/shared/ui';

/**
 * Универсальный скелетон формы проекта (название, описание, статус).
 * Используется в диалогах создания/редактирования/настроек.
 */
export const ProjectFormSkeleton = () => {
  return (
    <div className="flex flex-col gap-6 sm:gap-7" aria-hidden="true">
      {/* Заголовок */}
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-4 w-3/4" />
      </div>

      {/* Поля формы */}
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-11 w-full" />
        </div>

        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-[120px] w-full" />
        </div>

        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-24" />
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-10 w-32" />
            <Skeleton className="h-10 w-32" />
            <Skeleton className="h-10 w-32" />
          </div>
        </div>
      </div>
    </div>
  );
};
