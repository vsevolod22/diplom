import { Card, CardContent, Skeleton } from '@/shared/ui';

/**
 * Показывает skeleton блока записи встречи во время загрузки страницы.
 * Возвращает JSX заглушки секции с медиаконтентом.
 */
export const MeetingRecordingSectionSkeleton = () => (
  <Card className="relative gap-7 border-border/60 bg-fill-secondary/70 p-6">
    <CardContent className="flex flex-col gap-7 p-0">
      <Skeleton className="h-64 w-full rounded-2xl bg-fill-tertiary/70 lg:h-96" />
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <div className="flex items-end justify-between border-b border-fill-quaternary pb-2">
            <div className="flex flex-wrap gap-4">
              <Skeleton className="h-7 w-20 rounded-full bg-fill-tertiary/60" />
              <Skeleton className="h-7 w-28 rounded-full bg-fill-tertiary/60" />
              <Skeleton className="h-7 w-24 rounded-full bg-fill-tertiary/60" />
              <Skeleton className="h-7 w-24 rounded-full bg-fill-tertiary/60" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-full bg-fill-tertiary/60" />
              <Skeleton className="size-9 rounded-full bg-fill-tertiary/60" />
            </div>
          </div>

          <Skeleton className="h-11 w-full rounded-xl bg-fill-tertiary/50" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-5 w-full rounded bg-fill-tertiary/50" />
          <Skeleton className="h-5 w-5/6 rounded bg-fill-tertiary/50" />
          <Skeleton className="h-5 w-2/3 rounded bg-fill-tertiary/50" />
          <Skeleton className="h-5 w-full rounded bg-fill-tertiary/50" />
        </div>
      </div>
    </CardContent>
    {/* <Skeleton className="absolute right-6 bottom-6 h-10 w-28 rounded-2xl bg-gradient-to-l from-purple-500/40 via-indigo-500/40 to-primary/40" /> */}
  </Card>
);
