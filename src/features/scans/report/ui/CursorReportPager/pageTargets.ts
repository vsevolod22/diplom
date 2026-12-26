import type { Attempt, Snapshot } from '../../model/reportPageSnapshot';

export function firstPage(): Attempt {
  return { cursor: undefined, index: 0, start: 0 };
}

function numberedTarget(page: Snapshot<unknown>, index: number, size: number, count: number): Attempt | null {
  if (index < 0 || index >= count || index === page.index) {
    return null;
  }

  const visited = page.entries[index];

  if (visited) {
    return { ...visited, index };
  }

  if (index === 0) {
    return firstPage();
  }

  // Cursor offsets are coordinates, never authority. Preserve the server-issued hashes.
  const basis = page.entries[page.index]?.cursor ?? page.description.nextCursor;

  if (!basis || page.description.offset === undefined) {
    return null;
  }

  try {
    const token = JSON.parse(atob(basis.replace(/-/g, '+').replace(/_/g, '/')));

    if (token.v !== 1 || !/^[a-f0-9]{64}$/.test(token.q) || !/^[a-f0-9]{64}$/.test(token.r)) {
      return null;
    }

    const start = index * size;
    const cursor = btoa(JSON.stringify({ v: 1, q: token.q, r: token.r, o: start }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    return { cursor, index, start };
  } catch {
    // A non-report-v1 cursor does not authorize arbitrary page jumps.
    return null;
  }
}

type PageTargets =
  | { mode: 'numbered'; pageIndex: number; pageCount: number; at: (index: number) => Attempt | null }
  | { mode: 'cursor'; previous: Attempt | null; next: Attempt | null };

export function pageTargets(
  page: Snapshot<unknown> | null,
  numberedPageSize: number | undefined,
  historyInvalid: boolean,
): PageTargets | null {
  if (!page) {
    return null;
  }

  const { index, description, entries, start } = page;
  const { total, offset, rowIds } = description;

  if (numberedPageSize && offset !== undefined) {
    const pageCount = total === null ? 0 : Math.ceil(total / numberedPageSize);

    if (pageCount < 2) {
      return null;
    }

    return {
      mode: 'numbered',
      pageIndex: index,
      pageCount,
      at: (to) => numberedTarget(page, to, numberedPageSize, pageCount),
    };
  }

  const nextCursor = description.nextCursor ?? null;

  if (!rowIds.length || (index === 0 && nextCursor === null)) {
    return null;
  }

  const previous = !historyInvalid && index > 0 ? entries[index - 1] : null;

  return {
    mode: 'cursor',
    previous: previous ? { ...previous, index: index - 1 } : null,
    next: nextCursor === null ? null : { cursor: nextCursor, index: index + 1, start: start + rowIds.length },
  };
}
