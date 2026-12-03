import type { SbomRow } from './model/types';

export function sbomRowKey(row: SbomRow) {
  return JSON.stringify([row.ecosystem, row.name, row.version]);
}

export function sameSbomRow(a: SbomRow, b: SbomRow) {
  return a.ecosystem === b.ecosystem && a.name === b.name && a.version === b.version;
}
