import type { ReactNode, Ref } from 'react';

export function HistoryAction({
  children,
  pending,
  onActivate,
  variant = 'secondary',
  ref,
}: {
  children: ReactNode;
  pending: boolean;
  onActivate: () => void;
  variant?: 'secondary' | 'ghost';
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={`scan-button scan-button--${variant} aria-disabled:cursor-wait aria-disabled:opacity-75`}
      aria-disabled={pending || undefined}
      onClick={() => {
        if (!pending) onActivate();
      }}
    >
      {children}
    </button>
  );
}
