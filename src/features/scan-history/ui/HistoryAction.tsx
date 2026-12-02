import type { ReactNode, Ref } from 'react';
import { Button } from '@/shared/ui/scan-primitives';

export function HistoryAction({
  children,
  pending,
  unavailable = false,
  onActivate,
  variant = 'secondary',
  className,
  ref,
}: {
  children: ReactNode;
  pending: boolean;
  unavailable?: boolean;
  onActivate: () => void;
  variant?: 'secondary' | 'ghost';
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const blocked = pending || unavailable;

  return (
    <Button
      ref={ref}
      type="button"
      variant={variant}
      className={className}
      aria-disabled={blocked || undefined}
      onClick={() => {
        if (!blocked) onActivate();
      }}
    >
      {children}
    </Button>
  );
}
