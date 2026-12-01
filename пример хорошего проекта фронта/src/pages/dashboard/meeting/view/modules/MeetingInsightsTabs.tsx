import { type EditReviewController, EditReviewTabs, type MeetingCommentQuote, MeetingTranscriptRow, type SelectionQuotePayload } from '@/features/meetings';
import { useIsMobile } from '@/shared/hooks';
import { normalizeSearchQuery } from '@/shared/utils';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { buildSummaryCopy, buildTodoCopy, buildTranscriptCopy, getPlaceholderByTab } from '../model/meeting-insights-copy';
import { MeetingInsightsTabsHeader } from './MeetingInsightsTabsHeader';
import type { MeetingInsightTabValue, MeetingInsightsTabsProps, TodoFieldPreview } from './MeetingInsightsTabs.types';

/**
 * Отрисовывает вкладки инсайтов встречи: summary, transcript и todo.
 * Принимает данные инсайтов и callbacks действий, возвращает JSX табов.
 */
export const MeetingInsightsTabs = ({
  controller,
  onQuoteToChat,
  onSelectionEditRequest,
  highlightedQuote,
  quoteNavigationToken,
  onClearHighlight,
  meetingId,
  meetingTitle,
  meetingUrl,
  todoIds: todoIdsProp,
  canExport = true,
  notificationHighlightedTab = null,
  notificationHighlightToken = 0,
  isSummaryUpdateHighlighted = false,
  isTranscriptUpdateHighlighted = false,
}: MeetingInsightsTabsProps) => {
  const { t, i18n } = useTranslation('meetings');
  const isXs = useIsMobile(640);
  const [activeTab, setActiveTab] = useState<MeetingInsightTabValue>('summary');
  const [search, setSearch] = useState('');
  const exportTriggerRef = useRef<HTMLButtonElement | null>(null);
  const todoIds = useMemo(
    () =>
      (todoIdsProp && todoIdsProp.length > 0
        ? todoIdsProp
        : controller.todoFields.map((field) => field.id).filter((id): id is string => Boolean(id))
      ).map((id) => id.trim()),
    [controller.todoFields, todoIdsProp],
  );
  const placeholderByTab = useMemo(() => getPlaceholderByTab(t), [t]);
  const normalizedSearch = useMemo(() => normalizeSearchQuery(search), [search]);
  const filteredTranscriptRows = useMemo<MeetingTranscriptRow[]>(() => {
    if (activeTab !== 'transcript' || normalizedSearch.length === 0) {
      return controller.transcriptRows;
    }

    return controller.transcriptRows.filter(
      (row) =>
        row.speaker.toLowerCase().includes(normalizedSearch) ||
        row.text.toLowerCase().includes(normalizedSearch),
    );
  }, [activeTab, controller.transcriptRows, normalizedSearch]);

  const filteredTodoFields = useMemo<TodoFieldPreview[]>(() => {
    if (activeTab !== 'todo' || normalizedSearch.length === 0) {
      return controller.todoFields as TodoFieldPreview[];
    }

    return (controller.todoFields as TodoFieldPreview[]).filter((field) =>
      (field.content ?? '').toLowerCase().includes(normalizedSearch),
    );
  }, [activeTab, controller.todoFields, normalizedSearch]);

  const handleCopyCurrentTab = useCallback(async () => {
    const payload =
      activeTab === 'transcript'
        ? buildTranscriptCopy(filteredTranscriptRows)
        : activeTab === 'todo'
          ? buildTodoCopy(filteredTodoFields, i18n.language, t)
          : buildSummaryCopy(controller.summary);

    if (!payload) {
      toast.error(t('view.insights.copy.empty'));
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      toast.error(t('view.insights.copy.clipboard_unavailable'));
      return;
    }

    try {
      await navigator.clipboard.writeText(payload);
      toast.success(t('view.insights.copy.success'));
    } catch (error) {
      console.error('Failed to copy insights', error);
      toast.error(t('view.insights.copy.error'));
    }
  }, [activeTab, controller.summary, filteredTodoFields, filteredTranscriptRows, i18n.language, t]);

  const handleTabChange = useCallback((nextTab: MeetingInsightTabValue) => {
    setActiveTab(nextTab);
    setSearch('');
  }, []);

  useEffect(() => {
    if (!notificationHighlightedTab || notificationHighlightToken <= 0) {
      return;
    }

    setActiveTab(notificationHighlightedTab);
    setSearch('');
  }, [notificationHighlightToken, notificationHighlightedTab]);

  const openExportDialog = useCallback(() => {
    if (!canExport) {
      return;
    }
    exportTriggerRef.current?.click();
  }, [canExport]);

  const renderHeader = useCallback(
    ({
      tabsList,
      isEditing,
      canUseEditing,
      startEditing,
      saveChanges,
      activeTab: headerTab,
    }: {
      tabsList: React.ReactNode;
      activeTab: MeetingInsightTabValue;
      isEditing: boolean;
      canUseEditing: boolean;
      startEditing: () => void;
      saveChanges: () => Promise<void>;
    }) => {
      const handleRequestEdit = () => {
        if (!canUseEditing) {
          toast.info(t('view.insights.edit_unavailable'));
          return;
        }
        if (isEditing) {
          void saveChanges();
          return;
        }
        startEditing();
      };

      return (
        <MeetingInsightsTabsHeader
          tabsList={tabsList}
          activeTab={headerTab}
          isEditing={isEditing}
          canUseEditing={canUseEditing}
          search={search}
          placeholder={placeholderByTab[activeTab]}
          isXs={isXs}
          canExport={canExport}
          meetingId={meetingId}
          meetingTitle={meetingTitle}
          meetingUrl={meetingUrl}
          todoIds={todoIds}
          exportTriggerRef={exportTriggerRef}
          t={t}
          onSearchChange={setSearch}
          onCopy={() => {
            void handleCopyCurrentTab();
          }}
          onRequestEdit={handleRequestEdit}
          onOpenExportDialog={openExportDialog}
        />
      );
    },
    [
      activeTab,
      canExport,
      handleCopyCurrentTab,
      isXs,
      meetingId,
      meetingTitle,
      meetingUrl,
      openExportDialog,
      placeholderByTab,
      search,
      t,
      todoIds,
    ],
  );
  return (
    <EditReviewTabs
      controller={controller}
      value={activeTab}
      onTabChange={handleTabChange}
      scrollContext="page"
      renderHeader={renderHeader}
      todoFilterQuery={search}
      transcriptFilterQuery={search}
      onQuoteToChat={onQuoteToChat}
      onSelectionEditRequest={onSelectionEditRequest}
      highlightedQuote={highlightedQuote}
      quoteNavigationToken={quoteNavigationToken}
      onClearHighlight={onClearHighlight}
      isSummaryUpdateHighlighted={isSummaryUpdateHighlighted}
      isTranscriptUpdateHighlighted={isTranscriptUpdateHighlighted}
    />
  );
};
