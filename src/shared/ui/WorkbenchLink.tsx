import { clsx } from 'clsx';
import type { ComponentPropsWithRef } from 'react';
import { Link } from 'react-router-dom';

export function WorkbenchLink({ className, ...props }: ComponentPropsWithRef<typeof Link>) {
  return <Link className={clsx('workbench-v2__text-link', className)} {...props} />;
}
