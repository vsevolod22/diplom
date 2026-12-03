import type { HTMLAttributes } from 'react';
import { clsx } from 'clsx';

export function Alert({
  tone = 'warning',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { tone?: 'warning' | 'danger' | 'neutral' }) {
  return <div className={clsx('scan-alert', `scan-alert--${tone}`, className)} {...props} />;
}
