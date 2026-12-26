import type { ReactNode } from 'react';

type FindingsGroupProps<Row> = {
  title: string;
  rows: Row[];
  renderRow: (row: Row) => ReactNode;
  showEmpty?: boolean;
};

export function FindingsGroup<Row extends { key: string }>({
  title,
  rows,
  renderRow,
  showEmpty = false,
}: FindingsGroupProps<Row>) {
  const label = `${title} · ${rows.length}`;

  if (rows.length === 0) {
    return showEmpty ? <p>{label}</p> : null;
  }

  return (
    <details className="github-compare__findings">
      <summary>{label}</summary>
      <ul>
        {rows.map((row) => (
          <li key={row.key}>{renderRow(row)}</li>
        ))}
      </ul>
    </details>
  );
}
