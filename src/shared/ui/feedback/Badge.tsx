import type { HTMLAttributes } from 'react';
import { clsx } from 'clsx';

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: 'neutral' | 'info' | 'warning' | 'danger' }) {
  return <span className={clsx('scan-badge', `scan-badge--${tone}`, className)} {...props} />;
}
