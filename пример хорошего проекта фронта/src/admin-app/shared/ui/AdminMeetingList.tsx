import { cn } from '@/shared/utils';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

export interface AdminMeetingListItem {
  dateLabel: string;
  id: string;
  projectLabel?: string | null;
  requesterEmail?: string | null;
  requesterName?: string | null;
  statusLabel: string;
  timeLabel?: string;
  title: string;
}

interface AdminMeetingListProps {
  className?: string;
  emptyStateText?: string;
  headerSlot?: ReactNode;
  isBackgroundFetching?: boolean;
  isLoading?: boolean;
  items: AdminMeetingListItem[];
  onItemClick?: (itemId: string) => void;
  selectedItemId?: string | null;
  title: string;
}

const SKELETON_ROWS = 4;

export const AdminMeetingList = ({
  className,
  emptyStateText = 'Элементы пока не найдены.',
  headerSlot,
  isBackgroundFetching = false,
  isLoading = false,
  items,
  onItemClick,
  selectedItemId = null,
  title,
}: AdminMeetingListProps) => {
  return (
    <section className={cn('space-y-4', className)}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold text-text-quaternary">{title}</h2>
          {isBackgroundFetching ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-text-tertiary">
              <Loader2 className="size-3.5 animate-spin" />
              Обновление...
            </span>
          ) : null}
        </div>
        {headerSlot}
      </header>

      <div className="space-y-3">
        {isLoading ? (
          Array.from({ length: SKELETON_ROWS }).map((_, index) => (
            <div
              key={index}
              className="h-24 animate-pulse rounded-2xl border border-fill-quaternary/70 bg-fill-secondary/70"
            />
          ))
        ) : items.length > 0 ? (
          items.map((item) => {
            const isSelected = selectedItemId === item.id;
            const content = (
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="line-clamp-2 text-base font-semibold text-text-quaternary">
                    {item.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                    <span className="inline-flex rounded bg-fill-tertiary px-2 py-0.5 font-semibold text-text-tertiary">
                      {item.statusLabel}
                    </span>
                    {item.projectLabel ? <span>{item.projectLabel}</span> : null}
                  </div>
                  {item.requesterName || item.requesterEmail ? (
                    <div className="text-xs text-text-secondary">
                      {item.requesterName ? <span className="font-medium">{item.requesterName}</span> : null}
                      {item.requesterName && item.requesterEmail ? ' • ' : null}
                      {item.requesterEmail}
                    </div>
                  ) : null}
                </div>

                <div className="shrink-0 text-xs text-text-secondary">
                  {item.timeLabel ? `${item.dateLabel} ${item.timeLabel}` : item.dateLabel}
                </div>
              </div>
            );

            const itemClassName = cn(
              'w-full rounded-2xl border px-4 py-4 text-left transition-colors',
              isSelected
                ? 'border-primary/40 bg-primary/8'
                : 'border-fill-quaternary/70 bg-fill-secondary/70 hover:bg-fill-tertiary/70',
              onItemClick ? 'cursor-pointer' : 'cursor-default',
            );

            if (onItemClick) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onItemClick(item.id)}
                  className={itemClassName}
                >
                  {content}
                </button>
              );
            }

            return (
              <article key={item.id} className={itemClassName}>
                {content}
              </article>
            );
          })
        ) : (
          <div className="rounded-2xl border border-fill-quaternary/70 bg-fill-secondary/70 px-4 py-5 text-sm text-text-secondary">
            {emptyStateText}
          </div>
        )}
      </div>
    </section>
  );
};
