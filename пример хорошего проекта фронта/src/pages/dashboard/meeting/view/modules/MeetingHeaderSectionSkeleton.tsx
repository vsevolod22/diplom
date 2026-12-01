import { Skeleton } from '@/shared/ui';

/**
 * Показывает skeleton шапки страницы встречи во время загрузки.
 * Возвращает JSX заглушки header-секции.
 */
export const MeetingHeaderSectionSkeleton = () => (
  <header className="flex flex-col gap-6">
    <Skeleton className="h-6 w-24 rounded-full bg-fill-quaternary/70" />

    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-72 max-w-full rounded-xl bg-fill-quaternary/70" />
        <div className="flex flex-wrap items-center gap-3">
          <Skeleton className="h-6 w-16 rounded-md bg-fill-quaternary/60" />
          <Skeleton className="h-6 w-24 rounded-md bg-fill-quaternary/60" />
          <Skeleton className="h-6 w-28 rounded-md bg-fill-quaternary/60" />
          <Skeleton className="h-6 w-24 rounded-md bg-fill-quaternary/60" />
          <Skeleton className="h-6 w-20 rounded-md bg-fill-quaternary/60" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Skeleton className="h-11 w-32 rounded-lg bg-fill-quaternary/60" />
        <Skeleton className="h-11 w-32 rounded-lg bg-fill-quaternary/60" />
        <Skeleton className="h-11 w-32 rounded-lg bg-fill-quaternary/60" />
      </div>
    </div>
  </header>
);
