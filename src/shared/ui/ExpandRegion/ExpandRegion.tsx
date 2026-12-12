import type { ReactNode } from 'react';
import { useExitContent } from '@/shared/hooks/useExitContent';
import './expand-region.css';

/**
 * A custom disclosure region that animates its height while keeping the
 * closed state out of the accessibility tree and the tab order immediately.
 * The content of the last open render stays mounted for the closing animation,
 * then is released, so hidden panels never keep interactive widgets alive.
 */
export function ExpandRegion({
  id,
  open,
  children,
  className,
}: {
  id?: string;
  open: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const content = useExitContent(open, children, 190);

  return (
    <div
      id={id}
      className={['expand-region', className].filter(Boolean).join(' ')}
      data-state={open ? 'open' : 'closed'}
      aria-hidden={open ? undefined : true}
      inert={open ? undefined : true}
    >
      <div className="expand-region__inner">{content}</div>
    </div>
  );
}
