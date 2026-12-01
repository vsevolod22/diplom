import type { MeetingCommentQuote } from '@/features/meetings/comments';
import { cn } from '@/shared/utils';
import type { BlockNoteEditor } from '@blocknote/core';
import { BlockNoteView } from '@blocknote/mantine';
import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { applyQuoteTextHighlight, clearQuoteHighlights } from '../../model/modules/quote-highlight';
import { ProcessingState } from './ProcessingState';

export interface SummaryTabProps {
  canEdit: boolean;
  allowSummaryEditing: boolean;
  isLoading: boolean;
  progressStage?: string | null;
  progressPercent?: number | null;
  editor: BlockNoteEditor | null;
  resolvedTheme: 'light' | 'dark';
  blockNoteThemeStyles: CSSProperties;
  isEditing: boolean;
  scrollContext?: 'page' | 'dialog';
  highlightedQuote?: MeetingCommentQuote | null;
  quoteNavigationToken?: number;
  isUpdateHighlighted?: boolean;
}

export const SummaryTab = memo(function SummaryTab({
  canEdit,
  allowSummaryEditing,
  isLoading,
  progressStage = null,
  progressPercent = null,
  editor,
  resolvedTheme,
  blockNoteThemeStyles,
  isEditing,
  scrollContext = 'page',
  highlightedQuote = null,
  quoteNavigationToken,
  isUpdateHighlighted = false,
}: SummaryTabProps) {
  const { t } = useTranslation('meetings');
  const isDialogContext = scrollContext === 'dialog';
  const stageLabel = progressStage
    ? t(`edit_review.progress_stages.${progressStage}`, { defaultValue: progressStage })
    : null;
  const containerClasses = useMemo(
    () =>
      cn(
        'rounded-2xl bg-transparent! d p-2',
        isDialogContext ? 'flex flex-col' : '',
        isDialogContext ? 'h-154 min-h-0' : 'max-h-[var(--main-height)]',
      ),
    [isDialogContext],
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }

    clearQuoteHighlights(container);

    if (isLoading || !editor) {
      return;
    }

    if (!highlightedQuote || highlightedQuote.source?.tab !== 'summary') {
      return;
    }

    const targetText = highlightedQuote.text.trim();
    if (!targetText) {
      return;
    }

    const blockId = highlightedQuote.source?.blockId ?? null;
    let searchRoot: Element = container;

    if (blockId) {
      const escapedId =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(blockId)
          : blockId.replace(/"/g, '\\"');
      searchRoot =
        container.querySelector(`[data-node-type="blockContainer"][data-id="${escapedId}"]`) ??
        container.querySelector(`[data-id="${escapedId}"]`) ??
        container.querySelector(`#${escapedId}`) ??
        container;
    }

    let applied = applyQuoteTextHighlight(searchRoot, targetText);
    if (!applied && searchRoot !== container) {
      applied = applyQuoteTextHighlight(container, targetText);
    }
    if (!applied && searchRoot instanceof HTMLElement && searchRoot !== container) {
      searchRoot.setAttribute('data-quote-highlight-block', 'true');
    }

    return () => {
      clearQuoteHighlights(container);
    };
  }, [editor, highlightedQuote, isLoading, quoteNavigationToken]);

  if (!canEdit) {
    return (
      <p className="rounded-2xl border border-dashed border-fill-tertiary bg-fill-secondary/30 p-4 text-sm text-text-secondary">
        {t('edit_review.summary.empty')}
      </p>
    );
  }

  if (isLoading || !editor) {
    return (
      <ProcessingState
        label={t('edit_review.summary.loading')}
        progress={progressPercent}
        stageLabel={stageLabel}
        progressKey="edit-review-progress"
      />
    );
  }

  const editorHeightClass = isDialogContext
    ? 'flex-1 min-h-0 overflow-y-auto'
    : 'max-h-[var(--main-height)] overflow-y-auto';

  return (
    <div
      ref={containerRef}
      className={cn(
        containerClasses,
        isUpdateHighlighted &&
          'bg-[rgba(36,99,235,0.14)] ring-1 ring-[rgba(36,99,235,0.45)] shadow-[0_0_0_1px_rgba(36,99,235,0.2),0_0_18px_rgba(36,99,235,0.16)] transition-all duration-700',
      )}
      style={blockNoteThemeStyles}
    >
      <BlockNoteView
        editor={editor}
        theme={resolvedTheme}
        editable={allowSummaryEditing && isEditing}
        className={`h-full max-sm:p-0 w-full rounded-xl bg-transparent [&_.bn-container]:h-full [&_.bn-container]:w-full [&_.bn-container]:bg-transparent [&_.bn-editor]:h-full [&_.bn-editor]:w-full max-md:[&_.tiptap]:pr-0! max-md:[&_.bn-editor]:pr-0! ${editorHeightClass} [&_[data-quote-highlight]]:bg-[rgba(36,99,235,0.4)] [&_[data-quote-highlight]]:rounded-[2px] [&_[data-quote-highlight-block]]:bg-[rgba(36,99,235,0.4)]`}
      />
    </div>
  );
});
