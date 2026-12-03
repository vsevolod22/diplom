import type { ComponentPropsWithoutRef } from 'react';

type InlineStatusProps = Omit<ComponentPropsWithoutRef<'p'>, 'role' | 'aria-atomic'>;

export function InlineStatus(props: InlineStatusProps) {
  return <p {...props} role="status" aria-atomic="true" />;
}
