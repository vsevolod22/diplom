import { clsx } from 'clsx';
import type { ComponentPropsWithRef } from 'react';
import { Link } from 'react-router-dom';
import { buttonVariants, type ButtonVariant } from './button-variants';

export function ButtonLink({
  className,
  variant = 'primary',
  ...props
}: ComponentPropsWithRef<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={clsx(buttonVariants[variant], className)} {...props} />;
}
