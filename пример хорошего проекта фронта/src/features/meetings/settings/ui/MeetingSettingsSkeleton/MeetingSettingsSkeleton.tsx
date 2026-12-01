import { Skeleton } from '@/shared/ui';

export const MeetingSettingsSkeleton = () => (
  <div className="flex flex-col gap-5">
    <div className="flex flex-col gap-2">
      <Skeleton className="h-4 w-28 rounded-md bg-fill-quaternary/50" />
      <Skeleton className="h-12 w-full rounded-xl bg-fill-quaternary/30" />
    </div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {[0, 1].map((slot) => (
        <div key={slot} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24 rounded-md bg-fill-quaternary/50" />
          <Skeleton className="h-14 w-full rounded-xl bg-fill-quaternary/30" />
        </div>
      ))}
    </div>
    <div className="flex flex-col gap-2">
      <Skeleton className="h-4 w-24 rounded-md bg-fill-quaternary/50" />
      <Skeleton className="h-12 w-full rounded-xl bg-fill-quaternary/30" />
    </div>
    <div className="flex justify-end gap-3">
      <Skeleton className="h-11 w-24 rounded-xl bg-fill-quaternary/40" />
      <Skeleton className="h-11 w-28 rounded-xl bg-fill-quaternary/40" />
    </div>
  </div>
);
