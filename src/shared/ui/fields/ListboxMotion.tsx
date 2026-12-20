import type { ComponentProps } from 'react';
import { useExitContent } from '@/shared/hooks/useExitContent';
import './listbox-motion.css';

/**
 * Keeps an inline listbox mounted for one short exit animation while making it
 * inert immediately, then renders content fresh after a quick re-open.
 */
export function ListboxMotion({
  open,
  className,
  children,
  ref,
  ...props
}: ComponentProps<'ul'> & { open: boolean }) {
  const content = useExitContent(open, children, 180);

  if (!open && content == null) {
    return null;
  }

  return (
    <ul
      {...props}
      ref={ref}
      aria-hidden={!open || undefined}
      inert={!open || undefined}
      data-closing={open ? undefined : ''}
      className={className ? `listbox-motion ${className}` : 'listbox-motion'}
    >
      {content}
    </ul>
  );
}
