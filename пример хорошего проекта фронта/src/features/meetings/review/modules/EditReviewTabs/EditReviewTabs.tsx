import '@blocknote/mantine/style.css';

import type { MeetingCommentQuote } from '@/features/meetings/comments';
import { FormError } from '@/shared/ui';
import { useCallback, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { EditReviewController } from '../../model/hooks/use-edit-review-controller';
import type { SelectionQuotePayload, TabValue } from '../../model/types/edit-review';
import { EditReviewSelectionPopover } from './EditReviewSelectionPopover';
import { EditReviewTabsHeader } from './EditReviewTabsHeader';
import { EditReviewTabsPanels } from './EditReviewTabsPanels';
import {
  computeEditReviewTabsState,
  normalizeEditReviewTabValue,
  resolveEditReviewQuoteHighlightState,
} from '../../model/modules/edit-review-tabs-state';
import { useEditReviewQuoteNavigation } from '../../model/modules/use-edit-review-quote-navigation';
import { useEditReviewSelection } from '../../model/modules/use-edit-review-selection';

export type { SelectionQuotePayload, TabValue } from '../../model/types/edit-review';
export type EditReviewScrollContext = 'page' | 'dialog';

export type EditReviewHeaderRenderParams = {
  tabsList: ReactNode;
  activeTab: TabValue;
  isEditing: boolean;
  canUseEditing: boolean;
  startEditing: () => void;
  saveChanges: () => Promise<void>;
};

export interface EditReviewTabsProps {
  controller: EditReviewController;
  allowEditing?: boolean;
  allowSummaryEditing?: boolean;
  defaultValue?: TabValue;
  value?: TabValue;
  onTabChange?: (value: TabValue) => void;
  forceEditing?: boolean;
  scrollContext?: EditReviewScrollContext;
  renderHeader?: (params: EditReviewHeaderRenderParams) => ReactNode;
  todoFilterQuery?: string;
  transcriptFilterQuery?: string;
  onQuoteToChat?: (quote: SelectionQuotePayload) => void;
  onSelectionEditRequest?: (payload: SelectionQuotePayload) => void;
  highlightedQuote?: MeetingCommentQuote | null;
  quoteNavigationToken?: number;
  onClearHighlight?: () => void;
  isSummaryUpdateHighlighted?: boolean;
  isTranscriptUpdateHighlighted?: boolean;
}

export interface EditReviewSelectionPopoverProps {
  className: string;
  popoverRef: RefObject<HTMLDivElement | null>;
  isPointerSelecting: boolean;
  isChatEnabled: boolean;
  resolveSelectionQuote: () => SelectionQuotePayload | null;
  onQuoteToChat: (quote: SelectionQuotePayload | null) => void;
  children: ReactNode;
}

export interface EditReviewTabsHeaderProps {
  activeTab: TabValue;
  isEditing: boolean;
  hasEditPermission: boolean;
  forceEditing: boolean;
  startEditing: () => void;
  saveChanges: () => Promise<void>;
  renderHeader?: (params: EditReviewHeaderRenderParams) => ReactNode;
}

export interface EditReviewTabsPanelsProps {
  controller: EditReviewController;
  currentTab: TabValue;
  tabsClass: string;
  tabsContentClass: string;
  headerNode: ReactNode;
  scrollContext: EditReviewScrollContext;
  forceEditing: boolean;
  summaryEditingEnabled: boolean;
  mutationEnabled: boolean;
  transcriptLoading: boolean;
  transcriptHighlightedId: string | null;
  transcriptHighlightedText: string | null;
  todoHighlightedId: string | null;
  highlightedQuote?: MeetingCommentQuote | null;
  quoteNavigationToken?: number;
  onTabValueChange: (nextValue: string) => void;
  onAddTodo: () => void;
  summaryContainerRef: RefObject<HTMLDivElement | null>;
  transcriptContainerRef: RefObject<HTMLDivElement | null>;
  todoContainerRef: RefObject<HTMLDivElement | null>;
  todoFilterQuery?: string;
  transcriptFilterQuery?: string;
  isSummaryUpdateHighlighted?: boolean;
  isTranscriptUpdateHighlighted?: boolean;
}

/**
 * Собирает вкладки review встречи, синхронизирует редактирование и навигацию по цитатам.
 * @returns JSX заголовка вкладок, панелей контента и связанных popover-состояний.
 */
export const EditReviewTabs = ({
  controller,
  allowEditing = true,
  allowSummaryEditing,
  defaultValue = 'summary',
  value,
  onTabChange,
  forceEditing = false,
  scrollContext = 'page',
  renderHeader,
  todoFilterQuery,
  transcriptFilterQuery,
  onQuoteToChat,
  highlightedQuote,
  quoteNavigationToken,
  onClearHighlight,
  isSummaryUpdateHighlighted = false,
  isTranscriptUpdateHighlighted = false,
}: EditReviewTabsProps) => {
  const { t } = useTranslation('meetings');
  const {
    appendTodo,
    isEditing,
    startEditing,
    saveChanges,
    transcriptRows,
    canEdit,
    isLoadingSummary,
    isSummaryError,
    summaryErrorMessage,
  } = controller;

  const {
    hasEditPermission,
    effectiveIsEditing,
    summaryEditingEnabled,
    mutationEnabled,
    transcriptLoading,
  } = computeEditReviewTabsState({
    canEdit,
    allowEditing,
    allowSummaryEditing,
    isEditing,
    forceEditing,
    isLoadingSummary,
    transcriptRowsCount: transcriptRows.length,
  });

  // Хранит активную вкладку, когда компонент работает без внешнего `value`.
  const [internalTab, setInternalTab] = useState<TabValue>(defaultValue);
  const currentTab = value ?? internalTab;
  const isDialogContext = scrollContext === 'dialog';
  const tabsWrapperClass = isDialogContext ? 'flex flex-1 min-h-0 flex-col' : 'flex flex-1 flex-col';
  const tabsClass = isDialogContext
    ? 'flex flex-1 min-h-0 flex-col gap-6 border border-fill-quaternary rounded-2xl p-4 overflow-auto'
    : 'flex flex-1 flex-col gap-6';
  const tabsContentClass = isDialogContext
    ? 'mt-0 flex h-154 min-h-0 flex-col gap-4'
    : 'mt-0 flex flex-col gap-4';

  const summaryContainerRef = useRef<HTMLDivElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const todoContainerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const { clearSelection, handlePointerDownCapture, isPointerSelecting, resolveSelectionQuote } =
    useEditReviewSelection({
      summaryContainerRef,
      transcriptContainerRef,
      todoContainerRef,
      popoverRef,
      onClearHighlight,
    });

  const handleAddTodo = useCallback(() => {
    appendTodo({ content: '', due: null, priority: 'medium', tags: [], assignee_ids: [], assignee_users: [] });
  }, [appendTodo]);

  const handleTabValueChange = useCallback(
    (nextValue: string) => {
      const normalized = normalizeEditReviewTabValue(nextValue);
      if (!value) {
        setInternalTab(normalized);
      }
      onTabChange?.(normalized);
    },
    [onTabChange, value],
  );

  const handleQuoteToChat = useCallback(
    (quote: SelectionQuotePayload | null) => {
      if (!quote || !onQuoteToChat) {
        clearSelection();
        return;
      }
      onQuoteToChat(quote);
      clearSelection();
    },
    [clearSelection, onQuoteToChat],
  );

  const { transcriptHighlightedText, todoHighlightedId, transcriptHighlightedId } =
    resolveEditReviewQuoteHighlightState(highlightedQuote);

  // TASK-128 contract markers:
  // const navigationRequest = resolveQuoteNavigationRequest({
  // if (currentTab !== navigationRequest.tab) {
  // element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  useEditReviewQuoteNavigation({
    currentTab,
    value,
    highlightedQuote,
    quoteNavigationToken,
    onTabChange,
    setInternalTab,
    summaryContainerRef,
    transcriptContainerRef,
    todoContainerRef,
  });

  return (
    <>
      <div className={tabsWrapperClass} onPointerDownCapture={handlePointerDownCapture}>
        <EditReviewSelectionPopover
          className={tabsWrapperClass}
          popoverRef={popoverRef}
          isPointerSelecting={isPointerSelecting}
          isChatEnabled={Boolean(onQuoteToChat)}
          resolveSelectionQuote={resolveSelectionQuote}
          onQuoteToChat={handleQuoteToChat}
        >
          <EditReviewTabsPanels
            controller={controller}
            currentTab={currentTab}
            tabsClass={tabsClass}
            tabsContentClass={tabsContentClass}
            headerNode={
              <EditReviewTabsHeader
                activeTab={currentTab}
                isEditing={effectiveIsEditing}
                hasEditPermission={hasEditPermission}
                forceEditing={forceEditing}
                startEditing={startEditing}
                saveChanges={saveChanges}
                renderHeader={renderHeader}
              />
            }
            scrollContext={scrollContext}
            forceEditing={forceEditing}
            summaryEditingEnabled={summaryEditingEnabled}
            mutationEnabled={mutationEnabled}
            transcriptLoading={transcriptLoading}
            transcriptHighlightedId={transcriptHighlightedId}
            transcriptHighlightedText={transcriptHighlightedText}
            todoHighlightedId={todoHighlightedId}
            highlightedQuote={highlightedQuote}
            quoteNavigationToken={quoteNavigationToken}
            onTabValueChange={handleTabValueChange}
            onAddTodo={handleAddTodo}
            summaryContainerRef={summaryContainerRef}
            transcriptContainerRef={transcriptContainerRef}
            todoContainerRef={todoContainerRef}
            todoFilterQuery={todoFilterQuery}
            transcriptFilterQuery={transcriptFilterQuery}
            isSummaryUpdateHighlighted={isSummaryUpdateHighlighted}
            isTranscriptUpdateHighlighted={isTranscriptUpdateHighlighted}
          />
        </EditReviewSelectionPopover>
      </div>
      {isSummaryError && (
        <FormError className="text-center" message={summaryErrorMessage ?? t('edit_review.errors.summary_load')} />
      )}
    </>
  );
};
