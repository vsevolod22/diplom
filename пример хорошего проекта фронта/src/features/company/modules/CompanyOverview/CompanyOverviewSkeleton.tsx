import { Skeleton } from '@/shared/ui';

/**
 * Отображает плейсхолдер карточки участника компании.
 * @returns Заглушку одной карточки пользователя.
 */
const UserCardSkeleton = () => (
  <article className="flex flex-col gap-3.5 rounded-2xl bg-fill-secondary p-5">
    <div className="flex justify-between gap-3">
      <div className="flex flex-col gap-2">
        <Skeleton className="size-10 rounded-xl bg-fill-quaternary/60" />
        <Skeleton className="h-4 w-24 rounded-lg bg-fill-quaternary/60" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-5 w-16 rounded-full bg-fill-quaternary/50" />
        <Skeleton className="size-6 rounded-full bg-fill-quaternary/30" />
      </div>
    </div>
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-3 w-16 rounded bg-fill-quaternary/40" />
        <Skeleton className="h-4 w-40 rounded-lg bg-fill-quaternary/30" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-3 w-20 rounded bg-fill-quaternary/40" />
        <Skeleton className="h-4 w-32 rounded-lg bg-fill-quaternary/30" />
      </div>
    </div>
  </article>
);

/**
 * Показывает экран загрузки обзора компании.
 * @returns Набор заглушек для страницы компании.
 */
export const CompanyOverviewSkeleton = () => (
  <main className="container mx-auto flex flex-col gap-6 px-5 py-6 lg:px-16 lg:py-19">
    <header className="flex flex-col gap-4 md:gap-7.5">
      <Skeleton className="size-10 rounded-2xl bg-fill-quaternary/60 lg:size-22" />
      <div className="flex flex-col gap-3 lg:gap-5">
        <Skeleton className="h-8 w-56 rounded-lg bg-fill-quaternary/60 lg:h-10 lg:w-80" />
        <div className="inline-flex items-center gap-2">
          <Skeleton className="size-5 rounded-full bg-fill-quaternary/70" />
          <Skeleton className="h-4 w-24 rounded-md bg-fill-quaternary/50" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-full max-w-3xl rounded-lg bg-fill-quaternary/40" />
          <Skeleton className="h-4 w-11/12 max-w-2xl rounded-lg bg-fill-quaternary/30" />
          <Skeleton className="h-4 w-2/3 max-w-xl rounded-lg bg-fill-quaternary/30" />
        </div>
      </div>
    </header>

    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-6 lg:gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2 rounded-xl bg-fill-secondary p-1.25">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-9 w-24 rounded-lg bg-fill-quaternary/40 sm:w-28" />
          ))}
        </div>
        <Skeleton className="hidden h-10 w-40 rounded-2xl bg-fill-quaternary/50 md:block" />
      </div>

      <div className="flex items-center justify-between md:hidden">
        <Skeleton className="h-6 w-44 rounded-lg bg-fill-quaternary/50" />
        <Skeleton className="h-10 w-32 rounded-2xl bg-fill-quaternary/50" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <UserCardSkeleton key={index} />
        ))}
      </div>
    </section>
  </main>
);

export default CompanyOverviewSkeleton;
