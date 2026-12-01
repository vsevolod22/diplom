import { Skeleton } from '@/shared/ui';

const PROJECT_CARD_AVATAR_SKELETON_KEYS = [
  'project-card-avatar-1',
  'project-card-avatar-2',
  'project-card-avatar-3',
  'project-card-avatar-4',
];

/**
 * Показывает skeleton карточки проекта на время загрузки списка.
 * @returns JSX плейсхолдера карточки проекта.
 */
export const ProjectCardSkeleton = () => (
  <div className="max-md:shrink-0 max-md:mb-4 max-md:min-w-80 flex h-40 w-full lg:w-64 shrink-0 flex-col justify-between bg-fill-secondary/50 gap-3 rounded-xl p-3 border border-border/50 lg:w-auto">
    <div className="flex items-start justify-between gap-3.5">
      <div className="flex flex-1 flex-col gap-2.5">
        <Skeleton className="h-7 w-24 rounded-lg" />
        <Skeleton className="h-5 w-full" />
      </div>
      <Skeleton className="size-6 rounded" />
    </div>
    <div className="flex items-center justify-between">
      <Skeleton className="h-6 w-32 rounded-lg" />
      <div className="flex items-center gap-1">
        <div className="-space-x-2 flex">
          {PROJECT_CARD_AVATAR_SKELETON_KEYS.map((key) => (
            <Skeleton key={key} className="size-5 rounded-full border border-background" />
          ))}
        </div>
      </div>
    </div>
  </div>
);
