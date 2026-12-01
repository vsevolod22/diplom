export const AdminCompanyCardSkeleton = () => (
  <div className="max-md:mb-4 max-md:min-w-80 max-md:shrink-0 flex h-40 w-full shrink-0 flex-col justify-between gap-3 rounded-xl border border-border/50 bg-fill-secondary/50 p-3 lg:w-64 lg:w-auto">
    <div className="flex items-start gap-3.5">
      <div className="flex flex-1 flex-col gap-2.5">
        <div className="h-7 w-24 animate-pulse rounded-lg bg-fill-tertiary/80" />
        <div className="h-5 w-full animate-pulse rounded bg-fill-tertiary/80" />
      </div>
    </div>

    <div className="flex items-center justify-between">
      <div className="h-6 w-32 animate-pulse rounded-lg bg-fill-tertiary/80" />
      <div className="-space-x-2 flex">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="size-5 animate-pulse rounded-full border border-background bg-fill-tertiary/80"
          />
        ))}
      </div>
    </div>
  </div>
);
