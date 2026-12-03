import type { ComponentPropsWithRef, HTMLAttributes } from 'react';
import { clsx } from 'clsx';
import { buttonVariants, type ButtonVariant } from './button-variants';

export function Card({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <div className={clsx('scan-card', className)} {...props} />;
}

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: 'neutral' | 'info' | 'warning' | 'danger' }) {
  return <span className={clsx('scan-badge', `scan-badge--${tone}`, className)} {...props} />;
}

export function Button({
  className,
  variant = 'primary',
  ...props
}: ComponentPropsWithRef<'button'> & { variant?: ButtonVariant }) {
  return <button className={clsx(buttonVariants[variant], className)} {...props} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <span className={clsx('block rounded-md bg-[#312b3f]', className)} aria-hidden="true" />;
}

export function Alert({
  tone = 'warning',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { tone?: 'warning' | 'danger' | 'neutral' }) {
  return <div className={clsx('scan-alert', `scan-alert--${tone}`, className)} {...props} />;
}
