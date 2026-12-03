import type { ComponentPropsWithoutRef } from 'react';

type InlineStatusProps = Pick<ComponentPropsWithoutRef<'p'>, 'children' | 'className' | 'id' | 'aria-live'>;

export function InlineStatus(props: InlineStatusProps) {
  return <p {...props} role="status" aria-atomic="true" />;
}
