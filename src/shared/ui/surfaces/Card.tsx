import type { HTMLAttributes } from 'react';
import { clsx } from 'clsx';

export function Card({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <div className={clsx('scan-card', className)} {...props} />;
}
