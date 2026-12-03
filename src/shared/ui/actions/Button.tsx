import type { ComponentPropsWithRef } from 'react';
import { clsx } from 'clsx';
import { buttonVariants, type ButtonVariant } from './button-variants';

export function Button({
  className,
  variant = 'primary',
  ...props
}: ComponentPropsWithRef<'button'> & { variant?: ButtonVariant }) {
  return <button className={clsx(buttonVariants[variant], className)} {...props} />;
}
