import type { compareInventories, compareVulnerabilities, VulnRow } from './scanComparison';
import { compareSeverityEvidence } from './scanSeverityEvidence';

const severityLevels = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const;

const isHigh = (row: VulnRow) => row.severity === 'CRITICAL' || row.severity === 'HIGH';
const bySeverity = (a: VulnRow, b: VulnRow) =>
  severityLevels.indexOf(a.severity) - severityLevels.indexOf(b.severity);

type PriorityFinding = { key: string; row: VulnRow; before?: VulnRow };

export function summarizeCveChanges({ delta, excluded }: ReturnType<typeof compareVulnerabilities>) {
  if (!delta) {
    return null;
  }

  const counts = severityLevels.map((severity) => ({ severity, A: 0, B: 0 }));
  const count = (row: VulnRow, side: 'A' | 'B') => {
    counts[severityLevels.indexOf(row.severity)][side]++;
  };
  const added = [...delta.added].sort((a, b) => bySeverity(a.row, b.row));
  const removed = [...delta.removed].sort((a, b) => bySeverity(a.row, b.row));
  const priorities: PriorityFinding[] = added.filter(({ row }) => isHigh(row));
  let unrankedIncreases = 0;

  for (const { row } of added) {
    count(row, 'B');
  }
  for (const { row } of removed) {
    count(row, 'A');
  }
  for (const { before, after } of delta.unchanged) {
    count(before, 'A');
    count(after, 'B');
  }
  for (const { key, before, after } of delta.changed) {
    count(before, 'A');
    count(after, 'B');

    if (!isHigh(after) || bySeverity(after, before) >= 0) {
      continue;
    }

    const sources = compareSeverityEvidence(before.severityEvidence, after.severityEvidence).sources;

    if (
      before.severity === 'UNKNOWN' ||
      sources !== 'same' ||
      before.severityEvidence?.limited ||
      after.severityEvidence?.limited
    ) {
      unrankedIncreases++;
      continue;
    }

    priorities.push({ key, row: after, before });
  }
  for (const { before, after } of delta.ambiguous) {
    for (const row of before) {
      count(row, 'A');
    }
    for (const row of after) {
      count(row, 'B');
    }
  }

  return {
    counts,
    added,
    removed,
    priorities: priorities.sort((a, b) => bySeverity(a.row, b.row)),
    unrankedIncreases,
    ambiguous: delta.ambiguous.length,
    excluded,
  };
}

export function summarizeInventoryChanges({ delta }: ReturnType<typeof compareInventories>) {
  if (!delta) {
    return null;
  }

  const paired = delta.changed.length + delta.unchanged.length;

  return {
    before: delta.ambiguous.reduce(
      (count, item) => count + item.before.length,
      paired + delta.removed.length,
    ),
    after: delta.ambiguous.reduce((count, item) => count + item.after.length, paired + delta.added.length),
    changed: delta.changed,
    added: delta.added.length,
    removed: delta.removed.length,
    ambiguous: delta.ambiguous.length,
  };
}
