import ArrowSort from '@/assets/icons/ArrowSort.svg?react';
import { cn } from '@/shared/utils';
import { type ColumnDef } from '@tanstack/react-table';
import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import type { ColumnKey, ColumnsBuildOptions, SortableColumn } from './createColumns.types';
import type { Meeting, MeetingsSortDir } from './MeetingsCard';
import { MeetingAccessesCell } from './MeetingAccessesCell';
import { MeetingActionsCell } from './MeetingActionsCell';
import { MeetingParticipantsCell } from './MeetingParticipantsCell';

const getSortDirection = (
  columnSort: false | 'asc' | 'desc',
  sortState: ColumnsBuildOptions['sortState'],
  sortBy: SortableColumn,
): MeetingsSortDir | null => {
  if (sortState) {
    return sortState.sortBy === sortBy ? sortState.sortDir : null;
  }

  return columnSort === false ? null : columnSort;
};

export const buildColumnsRegistry = (
  t: TFunction<'meetings'>,
  options?: ColumnsBuildOptions,
): Record<ColumnKey, ColumnDef<Meeting>> => ({
  title: {
    accessorKey: 'title',
    header: t('card.columns.title'),
    size: 280,
    minSize: 200,
    maxSize: 320,
    cell: ({ row }) => {
      const meeting = row.original;

      if (options?.onOpenMeeting) {
        return (
          <div className="flex max-w-85 flex-col gap-1">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                options.onOpenMeeting?.(meeting);
              }}
              title={meeting.title}
              className="truncate text-left font-semibold text-base text-text-quaternary"
            >
              {meeting.title}
            </button>
          </div>
        );
      }

      return (
        <div className="flex max-w-85 flex-col gap-1">
          <Link
            to={`/meetings/${meeting.id}`}
            title={meeting.title}
            className="truncate font-semibold text-base text-text-quaternary"
          >
            {meeting.title}
          </Link>
        </div>
      );
    },
  },
  duration: {
    accessorKey: 'duration',
    header: ({ column }) => {
      const direction = getSortDirection(column.getIsSorted(), options?.sortState, 'duration');

      return (
        <button
          type="button"
          onClick={() => {
            if (options?.onSortChange) {
              options.onSortChange('duration');
              return;
            }

            column.toggleSorting(column.getIsSorted() === 'asc');
          }}
          className="flex items-center gap-1.5 font-bold text-base text-text-secondary transition-colors hover:text-text-tertiary"
        >
          <span>{t('card.columns.duration')}</span>
          <ArrowSort
            className={cn(
              'shrink-0 transition-transform duration-200',
              direction === 'asc' ? 'rotate-180' : '',
            )}
          />
        </button>
      );
    },
    cell: ({ row }) => (
      <div className="inline-flex items-center rounded bg-fill-tertiary px-1.5 py-0.5">
        <span className="font-semibold text-base text-text-tertiary">{row.getValue('duration')}</span>
      </div>
    ),
  },
  project: {
    accessorKey: 'project',
    header: () => (
      <button
        type="button"
        className="flex items-center gap-1 font-bold text-base text-text-secondary transition-colors hover:text-text-tertiary"
      >
        <span>{t('card.columns.project')}</span>
      </button>
    ),
    cell: ({ row }) => (
      <span className="font-semibold text-base text-text-quaternary">{row.getValue('project')}</span>
    ),
  },
  date: {
    accessorKey: 'dateLabel',
    header: ({ column }) => {
      const direction = getSortDirection(column.getIsSorted(), options?.sortState, 'start_datetime');

      return (
        <button
          type="button"
          onClick={() => {
            if (options?.onSortChange) {
              options.onSortChange('start_datetime');
              return;
            }

            column.toggleSorting(column.getIsSorted() === 'asc');
          }}
          className="flex items-center gap-1.5 font-bold text-base text-text-secondary transition-colors hover:text-text-tertiary"
        >
          <span>{t('card.columns.date')}</span>
          <ArrowSort
            className={cn(
              'shrink-0 transition-transform duration-200',
              direction === 'asc' ? 'rotate-180' : '',
            )}
          />
        </button>
      );
    },
    cell: ({ row }) => {
      const meeting = row.original;
      const formatted = meeting.timeLabel ? `${meeting.dateLabel} ${meeting.timeLabel}` : meeting.dateLabel;

      return <span className="font-semibold text-base text-text-tertiary">{formatted}</span>;
    },
  },
  participants: {
    accessorKey: 'participants',
    header: t('card.columns.participants'),
    cell: ({ row }) => <MeetingParticipantsCell participants={row.original.participants ?? []} t={t} />,
  },
  accesses: {
    accessorKey: 'accesses',
    header: t('card.columns.accesses'),
    cell: ({ row }) => <MeetingAccessesCell accesses={row.original.accesses} t={t} />,
  },
  actions: {
    id: 'actions',
    enableHiding: false,
    cell: ({ row }) => (
      <MeetingActionsCell meeting={row.original} t={t} onOpenSettings={options?.onOpenSettings} />
    ),
  },
});
