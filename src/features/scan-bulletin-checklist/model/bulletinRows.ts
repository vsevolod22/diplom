import type { PackageLookup, PackageSource } from '@/features/saved-package-lookup';
import {
  bulletinCandidates,
  resolveBulletinSource,
  type indexBulletinHistory,
  type BulletinSheet,
} from '../scanBulletinChecklistModel';

export type CheckedRow = { source: PackageSource; result: PackageLookup };
type IndexedSource = { source: PackageSource; index: number };

const reportKey = (source: PackageSource) => JSON.stringify([source.scanId, source.image, source.platform]);

export function prepareBulletinRows(
  history: ReturnType<typeof indexBulletinHistory>,
  sheet: BulletinSheet | null,
) {
  const sources: IndexedSource[] = [];
  const rows = (sheet?.rows ?? []).map((row, index) => {
    const candidates = bulletinCandidates(history, row.original);
    const source = resolveBulletinSource(row.target, candidates);

    if (source) {
      sources.push({ source, index });
    }

    return { row, candidates, source };
  });

  return { rows, sources };
}

export function matchCheckedRow(source: PackageSource | null, checked?: CheckedRow) {
  return checked &&
    source &&
    checked.source.scanId === source.scanId &&
    checked.source.image === source.image &&
    checked.source.platform === source.platform
    ? checked
    : undefined;
}

// Several release rows can share one report, but each row keeps its own result.
export function planBulletinLookup(sources: IndexedSource[]) {
  const unique = new Map(sources.map(({ source }) => [reportKey(source), source]));

  function assignResults(results: readonly PackageLookup[]) {
    const byReport = new Map([...unique.keys()].map((key, index) => [key, results[index]]));
    const checked = new Map<number, CheckedRow>();
    sources.forEach(({ source, index }) => {
      const result = byReport.get(reportKey(source));

      if (result) {
        checked.set(index, { source, result });
      }
    });

    return checked;
  }

  return { reports: [...unique.values()], assignResults };
}
