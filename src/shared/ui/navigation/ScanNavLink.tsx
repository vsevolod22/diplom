import { clsx } from 'clsx';
import type { ComponentPropsWithRef } from 'react';
import { Link } from 'react-router-dom';
import './scan-nav-link.css';

export function ScanNavLink({ className, ...props }: ComponentPropsWithRef<typeof Link>) {
  return <Link className={clsx('scan-nav-link', className)} {...props} />;
}
