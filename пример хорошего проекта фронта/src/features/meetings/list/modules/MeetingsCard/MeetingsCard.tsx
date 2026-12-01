import { MeetingSettingsDialog } from '@/features/meetings/settings';
import { useIsMobile } from '@/shared/hooks';
import {
  getCoreRowModel,
  getSortedRowModel,
  type ColumnDef,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type {
  Meeting,
  MeetingsCardClickAction,
  MeetingsHeaderActionType,
  MeetingsSortBy,
  MeetingsSortDir,
} from '../../model/types/meeting-list';
import { type ColumnKey, createColumns } from './createColumns';
import { MeetingsCardDesktopView } from './MeetingsCardDesktopView';
import { MeetingsCardMobileView } from './MeetingsCardMobileView';
import type { ColumnsConfig } from './createColumns.types';

export type {
  Meeting,
  MeetingParticipant,
  MeetingsCardClickAction,
  MeetingsHeaderActionType,
  MeetingsSortBy,
  MeetingsSortDir,
} from '../../model/types/meeting-list';

export interface MeetingsCardProps {
  data: Meeting[];
  columns?: ColumnDef<Meeting>[];
  optionalColumns?: ColumnsConfig;
  isLoading?: boolean;
  isBackgroundFetching?: boolean;
  isFetchingNextPage?: boolean;
  className?: string;
  cardTitle?: string;
  stripedRows?: boolean;
  headerButton?: ReactNode;
  headerActionType?: MeetingsHeaderActionType;
  isSearching?: boolean;
  emptyStateText?: string;
  endSlot?: ReactNode;
  clickAction?: MeetingsCardClickAction;
  onMeetingClick?: (meeting: Meeting) => void;
  showMobileActions?: boolean;
  sortState?: {
    sortBy: MeetingsSortBy;
    sortDir: MeetingsSortDir;
  };
  onSortChange?: (sortBy: MeetingsSortBy) => void;
}

const DEFAULT_COLUMNS: ColumnKey[] = ['title', 'duration', 'date', 'participants'];

const filterDraftMeetings = (
  data: Meeting[],
  translate: (key: string, options?: Record<string, string>) => string,
): Meeting[] =>
  data.filter((item) => {
    const projectTitle = item.project?.trim() ?? '';
    const meetingTitle = item.title?.trim() ?? '';
    const defaultProjectTitle = translate('card.default_project_title');
    const defaultMeetingTitle = translate('card.default_meeting_title');
    const defaultProjectTitleRu = translate('card.default_project_title', { lng: 'ru' });
    const defaultMeetingTitleRu = translate('card.default_meeting_title', { lng: 'ru' });
    const isProjectDraft = projectTitle === defaultProjectTitle || projectTitle === defaultProjectTitleRu;
    const isMeetingDraft = meetingTitle === defaultMeetingTitle || meetingTitle === defaultMeetingTitleRu;
    return !isProjectDraft && !isMeetingDraft;
  });

/**
 * Feature-widget: список встреч с интегрированными action-диалогами.
 *
 * Компонент совмещает presentational list (таблица, карточки, сортировка)
 * с composition диалогов действий (settings, share, participants, delete).
 * Это допустимо для feature-widget: зависимости на `settings`, `members`,
 * `core` и `share` являются осознанными и не выносятся в presentational слой,
 * пока переработка per-row action cells не станет оправданной.
 *
 * @returns JSX карточки списка встреч и диалога настроек встречи.
 */
export const MeetingsCard = ({
  data,
  columns: overrideColumns,
  optionalColumns,
  isLoading = false,
  isBackgroundFetching = false,
  isFetchingNextPage = false,
  className,
  stripedRows = true,
  cardTitle,
  headerButton,
  headerActionType = 'add',
  isSearching = false,
  emptyStateText,
  endSlot,
  clickAction = 'navigate',
  onMeetingClick,
  showMobileActions = true,
  sortState,
  onSortChange,
}: MeetingsCardProps) => {
  const { t } = useTranslation('meetings');
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [settingsMeetingId, setSettingsMeetingId] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const handleSettingsOpenChange = useCallback((nextOpen: boolean) => {
    setIsSettingsOpen(nextOpen);
    if (!nextOpen) {
      setSettingsMeetingId(null);
    }
  }, []);

  const handleOpenSettings = useCallback((meetingId: string) => {
    setSettingsMeetingId(meetingId);
    setIsSettingsOpen(true);
  }, []);

  const handleOpenMeeting = useCallback(
    (meeting: Meeting) => {
      if (clickAction === 'settings') {
        handleOpenSettings(meeting.id);
        return;
      }

      if (clickAction === 'custom') {
        onMeetingClick?.(meeting);
        return;
      }

      navigate(`/meetings/${meeting.id}`);
    },
    [clickAction, handleOpenSettings, navigate, onMeetingClick],
  );

  const handleHeaderActionClick = useCallback(() => {
    navigate(headerActionType === 'all' ? '/meetings' : '/meetings/create');
  }, [headerActionType, navigate]);

  const filteredData = useMemo(() => filterDraftMeetings(data, t), [data, t]);
  const shouldUseMeetingClickHandler = clickAction !== 'navigate';
  const tableColumns =
    overrideColumns ??
    createColumns(t, DEFAULT_COLUMNS, optionalColumns, {
      onOpenSettings: handleOpenSettings,
      onOpenMeeting: shouldUseMeetingClickHandler ? handleOpenMeeting : undefined,
      sortState,
      onSortChange,
    });
  const resolvedEmptyStateText = emptyStateText ?? (isSearching ? t('card.search_empty') : t('card.empty'));
  const hasRows = isLoading || filteredData.length > 0;

  const table = useReactTable({
    data: filteredData,
    columns: tableColumns,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row.id,
    state: { sorting },
  });

  const settingsDialog =
    settingsMeetingId && isSettingsOpen ? (
      <MeetingSettingsDialog
        meetingId={settingsMeetingId}
        open={isSettingsOpen}
        onOpenChange={handleSettingsOpenChange}
        onClose={() => handleSettingsOpenChange(false)}
      />
    ) : null;

  if (isMobile) {
    return (
      <>
        {settingsDialog}
        <MeetingsCardMobileView
          isLoading={isLoading}
          isBackgroundFetching={isBackgroundFetching}
          isFetchingNextPage={isFetchingNextPage}
          cardTitle={cardTitle}
          headerButton={headerButton}
          headerActionType={headerActionType}
          filteredData={filteredData}
          emptyStateText={resolvedEmptyStateText}
          endSlot={endSlot}
          onOpenMeeting={handleOpenMeeting}
          onOpenSettings={handleOpenSettings}
          onHeaderActionClick={handleHeaderActionClick}
          showActions={showMobileActions}
        />
      </>
    );
  }

  return (
    <>
      {settingsDialog}
      <MeetingsCardDesktopView
        table={table}
        tableColumnsLength={tableColumns.length}
        hasRows={hasRows}
        isLoading={isLoading}
        isBackgroundFetching={isBackgroundFetching}
        isFetchingNextPage={isFetchingNextPage}
        stripedRows={stripedRows}
        cardTitle={cardTitle}
        headerButton={headerButton}
        headerActionType={headerActionType}
        className={className}
        emptyStateText={resolvedEmptyStateText}
        endSlot={endSlot}
        onHeaderActionClick={handleHeaderActionClick}
        onRowClick={shouldUseMeetingClickHandler ? handleOpenMeeting : undefined}
      />
    </>
  );
};
