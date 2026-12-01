import type { ColumnDef } from '@tanstack/react-table';
import type { TFunction } from 'i18next';
import { buildColumnsRegistry } from './createColumns.registry';
import type { ColumnKey, ColumnsBuildOptions, ColumnsConfig } from './createColumns.types';
import type { Meeting } from './MeetingsCard';

const COLUMNS_ORDER: ColumnKey[] = [
  'title',
  'duration',
  'project',
  'date',
  'participants',
  'accesses',
  'actions',
];

export type { ColumnKey, ColumnsBuildOptions, ColumnsConfig } from './createColumns.types';

export const createColumns = (
  t: TFunction<'meetings'>,
  defaultColumns: ColumnKey[],
  optionalColumns?: ColumnKey[],
  options?: ColumnsBuildOptions,
): ColumnDef<Meeting>[] => {
  const selectedKeysSet = new Set([...defaultColumns, ...(optionalColumns ?? [])]);
  const registry = buildColumnsRegistry(t, options);
  return COLUMNS_ORDER.filter((key) => selectedKeysSet.has(key)).map((key) => registry[key]);
};
