import { useState, type ReactNode } from 'react';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';

export function DeltaGroup<T extends { key: string }>({
  label,
  rows,
  render,
}: {
  label: string;
  rows: readonly T[];
  render: (row: T) => ReactNode;
}) {
  const [limit, setLimit] = useState(10);
  if (!rows.length)
    return (
      <p className="scan-compare__group scan-compare__group--empty">
        <span>{label}</span>
        <strong>0</strong>
      </p>
    );
  return (
    <details className="scan-compare__group">
      <summary>
        <span>{label}</span>
        <strong>{rows.length}</strong>
      </summary>
      <ul>
        {rows.slice(0, limit).map((item) => (
          <li key={item.key}>{render(item)}</li>
        ))}
      </ul>
      {rows.length > 10 ? (
        <GuardedButton
          variant="ghost"
          aria-disabled={limit >= rows.length || undefined}
          onClick={() => {
            if (limit < rows.length) setLimit((value) => value + 10);
          }}
        >
          {limit < rows.length ? 'Показать ещё' : 'Все записи показаны'}{' '}
          <span className="sr-only">({label})</span>
        </GuardedButton>
      ) : null}
    </details>
  );
}

export const version = (before: string, after?: string) => (
  <code>
    {before}
    {after && before !== after ? ` → ${after}` : ''}
  </code>
);
