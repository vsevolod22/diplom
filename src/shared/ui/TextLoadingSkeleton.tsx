import { Skeleton } from './scan-primitives';

export function TextLoadingSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <Skeleton className={compact ? 'h-4 w-40 max-w-full' : 'h-5 w-48 max-w-full'} />
      <Skeleton className="h-3 w-full max-w-lg" />
      <Skeleton className="h-3 w-3/4 max-w-sm" />
    </>
  );
}
