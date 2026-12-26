import type { ReactNode } from 'react';

const PREVIEW_SIZE = 3;

type PreviewProps<Entry> = {
  rows: readonly Entry[];
  leading?: ReactNode;
  renderRow: (entry: Entry) => ReactNode;
};

export function PreviewList<Entry extends { key: string }>({
  rows,
  leading,
  renderRow,
}: PreviewProps<Entry>) {
  if (!leading && !rows.length) {
    return null;
  }

  return (
    <ul className="scan-changes__list" role="list">
      {leading}
      {rows.slice(0, PREVIEW_SIZE).map((entry) => (
        <li key={entry.key}>{renderRow(entry)}</li>
      ))}
    </ul>
  );
}
