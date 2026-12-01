import { Tabs, TabsContent } from '@/shared/ui';
import { TodoTab } from '@/features/meetings/todo';
import type { EditReviewTabsPanelsProps } from './EditReviewTabs';
import { SummaryTab } from './SummaryTab';
import { TranscriptTab } from './TranscriptTab';

/**
 * Разворачивает контент вкладок review и прокидывает в них общий controller state.
 * @returns Контейнер `Tabs` с активной панелью summary, transcript или todo.
 */
export const EditReviewTabsPanels = ({
  controller,
  currentTab,
  tabsClass,
  tabsContentClass,
  headerNode,
  scrollContext,
  forceEditing,
  summaryEditingEnabled,
  mutationEnabled,
  transcriptLoading,
  transcriptHighlightedId,
  transcriptHighlightedText,
  todoHighlightedId,
  highlightedQuote,
  quoteNavigationToken,
  onTabValueChange,
  onAddTodo,
  summaryContainerRef,
  transcriptContainerRef,
  todoContainerRef,
  todoFilterQuery,
  transcriptFilterQuery,
  isSummaryUpdateHighlighted,
  isTranscriptUpdateHighlighted,
}: EditReviewTabsPanelsProps) => {
  const {
    form,
    todoFields,
    removeTodo,
    projectAssignees,
    isProjectUsersLoading,
    projectId,
    transcriptRows,
    onTranscriptChange,
    editor,
    resolvedTheme,
    blockNoteThemeStyles,
    canEdit,
    isLoadingSummary,
    isSummaryProcessing,
    isSummaryNoAudio,
    summaryProgressStage,
    summaryProgress,
  } = controller;

  return (
    <Tabs value={currentTab} onValueChange={onTabValueChange} className={tabsClass}>
      {headerNode}

      {currentTab === 'summary' && (
        <TabsContent value="summary" className={tabsContentClass}>
          <div ref={summaryContainerRef} data-quote-tab="summary" className="contents">
            <SummaryTab
              canEdit={canEdit}
              allowSummaryEditing={summaryEditingEnabled}
              isLoading={isLoadingSummary}
              progressStage={summaryProgressStage}
              progressPercent={summaryProgress}
              editor={editor}
              resolvedTheme={resolvedTheme}
              blockNoteThemeStyles={blockNoteThemeStyles}
              isEditing={mutationEnabled || forceEditing}
              scrollContext={scrollContext}
              highlightedQuote={highlightedQuote}
              quoteNavigationToken={quoteNavigationToken}
              isUpdateHighlighted={isSummaryUpdateHighlighted}
            />
          </div>
        </TabsContent>
      )}

      {currentTab === 'transcript' && (
        <TabsContent value="transcript" className={tabsContentClass}>
          <div ref={transcriptContainerRef} data-quote-tab="transcript" className="contents">
            <TranscriptTab
              canEdit={canEdit}
              allowEditing={mutationEnabled && !isSummaryProcessing}
              isLoading={transcriptLoading}
              isProcessing={isSummaryProcessing}
              isNoAudio={isSummaryNoAudio}
              progressStage={summaryProgressStage}
              progressPercent={summaryProgress}
              transcriptRows={transcriptRows}
              onTranscriptChange={onTranscriptChange}
              filterQuery={transcriptFilterQuery}
              scrollContext={scrollContext}
              highlightedRowId={transcriptHighlightedId}
              highlightedText={transcriptHighlightedText}
              quoteNavigationToken={quoteNavigationToken}
              isUpdateHighlighted={isTranscriptUpdateHighlighted}
            />
          </div>
        </TabsContent>
      )}

      {currentTab === 'todo' && (
        <TabsContent value="todo" className={tabsContentClass}>
          <div ref={todoContainerRef} data-quote-tab="todo" className="contents">
            <TodoTab
              canEdit={canEdit}
              allowEditing={mutationEnabled}
              control={form.control}
              errors={form.formState.errors}
              todoFields={todoFields}
              onAddTodo={onAddTodo}
              onRemoveTodo={removeTodo}
              projectAssignees={projectAssignees}
              isProjectUsersLoading={isProjectUsersLoading}
              projectId={projectId}
              isLoading={isLoadingSummary}
              filterQuery={todoFilterQuery}
              scrollContext={scrollContext}
              highlightedTodoId={todoHighlightedId}
            />
          </div>
        </TabsContent>
      )}
    </Tabs>
  );
};
