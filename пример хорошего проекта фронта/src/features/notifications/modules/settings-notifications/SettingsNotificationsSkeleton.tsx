import { Skeleton } from '@/shared/ui';
import { SETTINGS_NOTIFICATION_CATEGORIES } from '@/features/notifications/model/constants/settings-notification-groups';

interface SettingsNotificationGroupSkeletonProps {
  rows: number;
}

const GroupSkeleton = ({ rows }: SettingsNotificationGroupSkeletonProps) => {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-fill-secondary px-4 py-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Skeleton className="h-5 w-44 rounded-lg bg-fill-quaternary/60" />
          <Skeleton className="h-4 w-full max-w-[520px] rounded-lg bg-fill-quaternary/40" />
        </div>
        <Skeleton className="mt-0.5 h-6 w-12 shrink-0 rounded-full bg-fill-quaternary/50" />
      </div>
      <div className="flex flex-col">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={`row-${index}`}
            className={`flex items-start gap-4 py-5 ${index === 0 ? 'border-t border-border/70' : ''}`}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Skeleton className="h-5 w-44 rounded-lg bg-fill-quaternary/40" />
              <Skeleton className="h-4 w-full max-w-[520px] rounded-lg bg-fill-quaternary/30" />
            </div>
            <Skeleton className="mt-0.5 h-6 w-12 shrink-0 rounded-full bg-fill-quaternary/40" />
          </div>
        ))}
      </div>
    </div>
  );
};

export const SettingsNotificationsSkeleton = () => {
  return (
    <div className="flex flex-col gap-7">
      {SETTINGS_NOTIFICATION_CATEGORIES.map((group, index) => (
        <GroupSkeleton key={`group-${index}`} rows={group.items.length} />
      ))}
    </div>
  );
};
