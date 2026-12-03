import { clsx } from 'clsx';

export function Skeleton({ className }: { className?: string }) {
  return <span className={clsx('block rounded-md bg-[#312b3f]', className)} aria-hidden="true" />;
}
