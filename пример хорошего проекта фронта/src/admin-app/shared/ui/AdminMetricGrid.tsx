import type { ReactNode } from 'react';
import { cn } from '@/shared/utils';

export interface AdminMetricGridItem {
  description: ReactNode;
  label: string;
  value: ReactNode;
}

interface AdminMetricGridProps {
  cardClassName?: string;
  className?: string;
  isLoading?: boolean;
  items: AdminMetricGridItem[];
  skeletonClassName?: string;
  skeletonCount?: number;
}

export const AdminMetricGrid = ({
  cardClassName,
  className,
  isLoading = false,
  items,
  skeletonClassName,
  skeletonCount = items.length,
}: AdminMetricGridProps) => {
  return (
    <div className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {isLoading
        ? Array.from({ length: skeletonCount }).map((_, index) => (
            <article
              key={index}
              className={cn('rounded-xl border border-border/50 bg-fill-secondary/50 p-3', skeletonClassName)}
            >
              <div className="flex h-full flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="h-7 w-28 animate-pulse rounded-lg bg-fill-tertiary/80" />
                  <div className="h-9 w-14 animate-pulse rounded-md bg-fill-tertiary/80" />
                </div>
                <div className="space-y-2">
                  <div className="h-5 w-full animate-pulse rounded bg-fill-tertiary/80" />
                  <div className="h-5 w-4/5 animate-pulse rounded bg-fill-tertiary/80" />
                </div>
              </div>
            </article>
          ))
        : items.map((item) => (
            <article
              key={item.label}
              className={cn('rounded-2xl bg-fill-secondary p-5 light:bg-white', cardClassName)}
            >
              <div className="text-sm font-medium uppercase">{item.label}</div>
              <div className="mt-3 text-4xl font-semibold tracking-tight text-text-quaternary">
                {item.value}
              </div>
              <p className="mt-2 text-sm leading-5 text-text-secondary">{item.description}</p>
            </article>
          ))}
    </div>
  );
};
