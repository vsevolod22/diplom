export type RowComparison<T> = {
  key: (row: T) => string;
  value: (row: T) => string;
  evidenceId?: (row: T) => string;
};

export type PairedRow<T> = { key: string; before: T; after: T };
export type OneSidedRow<T> = { key: string; row: T };
export type AmbiguousRow<T> = { key: string; before: T[]; after: T[] };

type RowDelta<T> = {
  added: OneSidedRow<T>[];
  removed: OneSidedRow<T>[];
  changed: PairedRow<T>[];
  unchanged: PairedRow<T>[];
  ambiguous: AmbiguousRow<T>[];
};

function indexRows<T>(rows: readonly T[], keyOf: RowComparison<T>['key']): Map<string, T[]> {
  const index = new Map<string, T[]>();

  for (const row of rows) {
    const key = keyOf(row);
    const group = index.get(key);

    if (group) {
      group.push(row);
    } else {
      index.set(key, [row]);
    }
  }

  return index;
}

// Keep exported evidence in the same order regardless of the browser locale.
function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}

function evidenceOrder<T>({ value, evidenceId }: RowComparison<T>) {
  return (left: T, right: T): number => {
    const order = compareText(value(left), value(right));

    if (order !== 0 || !evidenceId) {
      return order;
    }

    return compareText(evidenceId(left), evidenceId(right));
  };
}

export function diffRows<T>(before: readonly T[], after: readonly T[], rule: RowComparison<T>): RowDelta<T> {
  const left = indexRows(before, rule.key);
  const right = indexRows(after, rule.key);
  const keys = new Set([...left.keys(), ...right.keys()]);
  const order = evidenceOrder(rule);
  const delta: RowDelta<T> = {
    added: [],
    removed: [],
    changed: [],
    unchanged: [],
    ambiguous: [],
  };

  for (const key of [...keys].sort()) {
    const previous = left.get(key) ?? [];
    const current = right.get(key) ?? [];
    const ambiguous = previous.length > 1 || current.length > 1;

    // Repeated keys cannot be paired uniquely, even on one side alone.
    if (ambiguous) {
      delta.ambiguous.push({
        key,
        before: previous.sort(order),
        after: current.sort(order),
      });
      continue;
    }

    if (previous.length === 0) {
      delta.added.push({ key, row: current[0] });
      continue;
    }

    if (current.length === 0) {
      delta.removed.push({ key, row: previous[0] });
      continue;
    }

    const pair = { key, before: previous[0], after: current[0] };
    const unchanged = rule.value(pair.before) === rule.value(pair.after);

    if (unchanged) {
      delta.unchanged.push(pair);
    } else {
      delta.changed.push(pair);
    }
  }

  return delta;
}
