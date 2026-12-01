import { flexRender } from '@tanstack/react-table';
import { ArrowRight, Loader2, Plus } from 'lucide-react';
import type { Table as ReactTableInstance } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { MeetingRowSkeleton } from './MeetingsCardSkeleton';
import type { Meeting, MeetingsHeaderActionType } from './MeetingsCard';

interface MeetingsCardDesktopViewProps {
  table: ReactTableInstance<Meeting>;
  tableColumnsLength: number;
  hasRows: boolean;
  isLoading: boolean;
  isBackgroundFetching: boolean;
  isFetchingNextPage: boolean;
  stripedRows: boolean;
  cardTitle?: string;
  headerButton?: ReactNode;
  headerActionType: MeetingsHeaderActionType;
  className?: string;
  emptyStateText: string;
  endSlot?: ReactNode;
  onHeaderActionClick: () => void;
  onRowClick?: (meeting: Meeting) => void;
}

export const MeetingsCardDesktopView = ({
  table,
  tableColumnsLength,
  hasRows,
  isLoading,
  isBackgroundFetching,
  isFetchingNextPage,
  stripedRows,
  cardTitle,
  headerButton,
  headerActionType,
  className,
  emptyStateText,
  endSlot,
  onHeaderActionClick,
  onRowClick,
}: MeetingsCardDesktopViewProps) => {
  const { t } = useTranslation('meetings');
  void isFetchingNextPage;

  return (
    <Card className={cn('flex h-full flex-col gap-0 p-0 ', className)}>
      {cardTitle ? (
        <div className="hidden items-center justify-between border-border border-b px-6 py-5.25 lg:flex">
          <h2 className="font-semibold text-[1.75rem]">{cardTitle}</h2>
          <div className="flex items-center gap-3">
            {isBackgroundFetching ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-text-tertiary">
                <Loader2 className="size-3.5 animate-spin" />
                {t('card.loading')}
              </span>
            ) : null}
            {headerButton ?? (
              <Button type="button" className="gap-2 self-start md:self-auto" onClick={onHeaderActionClick}>
                {headerActionType === 'all' ? t('card.actions.show_all') : t('card.actions.create')}
                {headerActionType === 'add' ? (
                  <Plus className="size-4" aria-hidden="true" />
                ) : (
                  <ArrowRight className="size-4" />
                )}
              </Button>
            )}
          </div>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 p-4">
        <Table className={cn('border-separate border-spacing-x-0 border-spacing-y-3', !hasRows && 'h-full')}>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="border-0 hover:bg-transparent">
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className="border-0 px-6 py-2 font-semibold text-base text-text-secondary"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className={cn(!hasRows && 'h-full')}>
            {isLoading ? (
              Array.from({ length: 10 }).map((_, index) => (
                <MeetingRowSkeleton key={index} isEven={index % 2 === 0} />
              ))
            ) : table.getRowModel().rows?.length > 0 ? (
              <>
                {table.getRowModel().rows.map((row, index) => {
                  const isEven = index % 2 === 0;
                  const visibleCells = row.getVisibleCells();
                  const isClickable = Boolean(onRowClick);

                  return (
                    <TableRow
                      key={row.id}
                      className={cn('mb-3 h-14 border-0', isClickable && 'cursor-pointer')}
                      onClick={() => onRowClick?.(row.original)}
                      onKeyDown={(event) => {
                        if (!isClickable) {
                          return;
                        }

                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onRowClick?.(row.original);
                        }
                      }}
                      tabIndex={isClickable ? 0 : undefined}
                    >
                      {visibleCells.map((cell, cellIndex) => {
                        const isFirstCell = cellIndex === 0;
                        const isLastCell = cellIndex === visibleCells.length - 1;

                        return (
                          <TableCell
                            key={cell.id}
                            className={cn(
                              'px-6 py-4',
                              stripedRows,
                              'bg-fill-secondary',
                              isFirstCell && 'rounded-l-lg',
                              isLastCell && 'rounded-r-lg',
                              isEven && stripedRows,
                            )}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
                {endSlot ? (
                  <TableRow className="border-0">
                    <TableCell colSpan={tableColumnsLength} className="border-0 px-0 py-4">
                      {endSlot}
                    </TableCell>
                  </TableRow>
                ) : null}
              </>
            ) : (
              <TableRow className="h-full">
                <TableCell colSpan={tableColumnsLength} className="h-full text-center align-middle">
                  <div className="flex h-full items-center justify-center">
                    <p className="text-text-secondary">{emptyStateText}</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
};
