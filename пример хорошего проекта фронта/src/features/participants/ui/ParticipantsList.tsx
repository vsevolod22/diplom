import { flexRender } from '@tanstack/react-table';
import { UserMinus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  Scroller,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { cn } from '@/shared/utils';

import type { ParticipantsListProps } from '../model/ui-types';

/**
 * Отрисовывает таблицу участников с состояниями загрузки и пустым списком.
 * @param table Инстанс tanstack-table с данными участников.
 * @param tableColumnsLength Количество колонок для colspan в пустом состоянии.
 * @param isLoading Флаг отображения скелетонов вместо данных.
 * @returns Таблицу участников или соответствующее состояние загрузки/пустоты.
 */
export const ParticipantsList = ({ table, tableColumnsLength, isLoading }: ParticipantsListProps) => {
  // Колонки для отображения скелетона, чтобы совпадали с таблицей.
  const skeletonColumns = table.getVisibleFlatColumns();
  // Проверяет, есть ли строки в таблице.
  const hasRows = table.getRowModel().rows.length > 0;
  const { t } = useTranslation('participants');

  return (
    <div className={cn('rounded-2xl')}>
      <Scroller className="md:h-85">
        <Table className="min-w-full text-text-secondary">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="border-fill-quaternary">
                {headerGroup.headers.map((header, index) => (
                  <TableHead
                    key={header.id}
                    className={cn(
                      'p-0 font-medium text-sm text-text-secondary tracking-wide',
                      index === headerGroup.headers.length - 1 ? 'text-right pr-2' : 'text-left',
                    )}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className="h-full">
            {isLoading ? (
              [...Array(4)].map((_, rowIndex) => (
                <TableRow key={`participants-skeleton-${rowIndex}`} className="border-transparent">
                  {skeletonColumns.map((column, columnIndex) => (
                    <TableCell key={column.id ?? columnIndex} className="py-3">
                      {columnIndex === 0 ? (
                        <div className="flex items-center gap-2.5">
                          <Skeleton className="size-8 rounded-lg" />
                          <div className="flex flex-col gap-1">
                            <Skeleton className="h-4 w-32 rounded" />
                            <Skeleton className="h-3 w-20 rounded" />
                          </div>
                        </div>
                      ) : (
                        <Skeleton className="h-4 w-24 rounded" />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : hasRows ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="border-transparent">
                  {row.getVisibleCells().map((cell, cellIndex) => (
                    <TableCell
                      key={cell.id}
                      className={cn(
                        'py-3 pr-4 pl-0 align-middle text-sm',
                        cellIndex === row.getVisibleCells().length - 1 && 'pr-2 text-right',
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow className="h-full md:h-60">
                <TableCell
                  colSpan={tableColumnsLength}
                  className="h-full text-center text-sm text-text-secondary"
                >
                  <div className="flex flex-col items-center gap-2">
                    <UserMinus className="size-6" />
                    <p>{t('list.empty')}</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Scroller>
    </div>
  );
};
