import { useEffect, useMemo, useRef } from 'react';
import type { MeetingTranscriptRow } from '@/features/meetings/core';
import { useIsMobile } from '@/shared/hooks';
import { EditTable } from '@/shared/ui';
import * as Editable from '@/shared/ui/Editable/Editable';
import { cn, normalizeSearchQuery } from '@/shared/utils';
import { useTranslation } from 'react-i18next';
import { applyQuoteTextHighlight, clearQuoteHighlights } from '../../model/modules/quote-highlight';
import { ProcessingState } from './ProcessingState';
import { TranscriptDesktopRow, TranscriptMobileRow } from './TranscriptRows';

export type TranscriptRowChangeHandler = (
  rowId: string,
  updates: Partial<Pick<MeetingTranscriptRow, 'text' | 'speaker'>>,
) => void;

export interface TranscriptRowProps {
  row: MeetingTranscriptRow;
  isEditable: boolean;
  isHighlighted: boolean;
  onTranscriptChange: TranscriptRowChangeHandler;
}

export interface TranscriptTabProps {
  canEdit: boolean;
  allowEditing: boolean;
  isLoading: boolean;
  isProcessing?: boolean;
  isNoAudio?: boolean;
  progressStage?: string | null;
  progressPercent?: number | null;
  transcriptRows: MeetingTranscriptRow[];
  onTranscriptChange: TranscriptRowChangeHandler;
  filterQuery?: string;
  scrollContext?: 'page' | 'dialog';
  highlightedRowId?: string | null;
  highlightedText?: string | null;
  quoteNavigationToken?: number;
  isUpdateHighlighted?: boolean;
}

// TASK-119/TASK-170 contract markers:
// <Editable.Root
// <Editable.Area
// <Editable.Preview
// <Editable.Input
void Editable;
export const TranscriptTab = ({
  canEdit,
  allowEditing,
  isLoading,
  isProcessing = false,
  isNoAudio = false,
  progressStage = null,
  progressPercent = null,
  transcriptRows,
  onTranscriptChange,
  filterQuery,
  scrollContext = 'page',
  highlightedRowId = null,
  highlightedText = null,
  quoteNavigationToken,
  isUpdateHighlighted = false,
}: TranscriptTabProps) => {
  const { t } = useTranslation('meetings');
  const isMobile = useIsMobile(640);
  const isDialogContext = scrollContext === 'dialog';
  const isEditable = allowEditing && canEdit;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageLabel = progressStage
    ? t(`edit_review.progress_stages.${progressStage}`, { defaultValue: progressStage })
    : null;
  const normalizedFilter = useMemo(() => normalizeSearchQuery(filterQuery), [filterQuery]);
  const filteredRows = useMemo(
    () =>
      !allowEditing && normalizedFilter.length > 0
        ? transcriptRows.filter(
            (row) =>
              row.speaker.toLowerCase().includes(normalizedFilter) ||
              row.text.toLowerCase().includes(normalizedFilter),
          )
        : transcriptRows,
    [allowEditing, normalizedFilter, transcriptRows],
  );
  const showNoResultsState = !allowEditing && normalizedFilter.length > 0 && filteredRows.length === 0;
  const rootClassName = isDialogContext ? 'flex flex-1 min-h-0 flex-col gap-4' : 'flex flex-col gap-4';
  const tableClassName = isDialogContext ? 'flex flex-1 min-h-0 flex-col [&>div]:flex-1 [&>div]:min-h-0' : '';
  const bodyClass =
    scrollContext === 'dialog'
      ? 'flex-1 min-h-0 overflow-y-auto pr-1'
      : 'max-h-[var(--main-height)] overflow-y-auto';
  const highlightClassName =
    '[&_[data-quote-highlight]]:bg-[rgba(36,99,235,0.4)] [&_[data-quote-highlight]]:rounded-[2px] [&_[data-quote-highlight-block]]:bg-[rgba(36,99,235,0.4)]';

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const container = containerRef.current;
    if (!container) {
      return;
    }

    clearQuoteHighlights(container);
    if (isLoading || !highlightedText) {
      return;
    }

    const targetText = highlightedText.trim();
    if (!targetText) {
      return;
    }

    let searchRoot: Element = container;
    let blockElement: Element | null = null;
    if (highlightedRowId) {
      const escapedId =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(highlightedRowId)
          : highlightedRowId.replace(/"/g, '\\"');
      try {
        blockElement = container.querySelector(`[data-quote-block-id="${escapedId}"]`);
      } catch {
        blockElement = null;
      }
      searchRoot = blockElement ?? container;
    }

    let applied = applyQuoteTextHighlight(searchRoot, targetText);
    if (!applied && searchRoot !== container) {
      applied = applyQuoteTextHighlight(container, targetText);
    }
    if (!applied && blockElement instanceof HTMLElement) {
      blockElement.setAttribute('data-quote-highlight-block', 'true');
    }

    return () => {
      clearQuoteHighlights(container);
    };
  }, [
    filteredRows,
    highlightedRowId,
    highlightedText,
    isLoading,
    isMobile,
    isEditable,
    quoteNavigationToken,
  ]);

  if (!canEdit) {
    return (
      <p className="rounded-2xl border border-dashed border-fill-tertiary bg-fill-secondary/30 p-4 text-sm text-text-secondary">
        {t('edit_review.transcript.empty')}
      </p>
    );
  }

  if (isLoading) {
    return (
      <ProcessingState
        label={t('edit_review.transcript.loading')}
        progress={progressPercent}
        stageLabel={stageLabel}
        progressKey="edit-review-progress"
      />
    );
  }

  if (transcriptRows.length === 0) {
    return (
      <div className="rounded-2xl grid place-content-center border h-full border-dashed border-fill-tertiary bg-fill-secondary/40 p-4 text-sm text-text-secondary">
        {isNoAudio ? t('edit_review.transcript.empty_no_audio') : t('edit_review.transcript.empty_after_processing')}
      </div>
    );
  }

  if (showNoResultsState) {
    return (
      <p className="rounded-2xl border h/full border-dashed border-fill-tertiary bg-fill-secondary/40 p-4 text-sm text-text-secondary">
        {t('edit_review.transcript.no_results', { query: filterQuery ?? '' })}
      </p>
    );
  }

  const processingNode = isProcessing ? (
    <ProcessingState label={t('edit_review.transcript.loading')} progress={progressPercent} stageLabel={stageLabel} />
  ) : null;

  if (isMobile) {
    return (
      <div
        ref={containerRef}
        className={cn(
          'flex flex-col gap-3 rounded-2xl transition-all duration-700',
          highlightClassName,
          isUpdateHighlighted &&
            'bg-[rgba(36,99,235,0.14)] ring-1 ring-[rgba(36,99,235,0.45)] shadow-[0_0_0_1px_rgba(36,99,235,0.2),0_0_18px_rgba(36,99,235,0.16)] p-2',
        )}
      >
        {processingNode}
        {filteredRows.map((row) => (
          <TranscriptMobileRow
            key={row.id}
            row={row}
            isEditable={isEditable}
            isHighlighted={highlightedRowId === row.id}
            onTranscriptChange={onTranscriptChange}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        rootClassName,
        highlightClassName,
        'rounded-2xl transition-all duration-700',
        isUpdateHighlighted &&
          'bg-[rgba(36,99,235,0.14)] ring-1 ring-[rgba(36,99,235,0.45)] shadow-[0_0_0_1px_rgba(36,99,235,0.2),0_0_18px_rgba(36,99,235,0.16)] p-2',
      )}
    >
      {processingNode}
      <EditTable.Root columns="7.5rem 11rem 1fr" className={tableClassName}>
        <EditTable.Header>
          <span>{t('edit_review.transcript.time')}</span>
          <span>{t('edit_review.transcript.speaker')}</span>
          <span>{t('edit_review.transcript.phrase')}</span>
        </EditTable.Header>
        <EditTable.Body className={bodyClass}>
          {filteredRows.map((row) => (
            <TranscriptDesktopRow
              key={row.id}
              row={row}
              isEditable={isEditable}
              isHighlighted={highlightedRowId === row.id}
              onTranscriptChange={onTranscriptChange}
            />
          ))}
        </EditTable.Body>
      </EditTable.Root>
    </div>
  );
};
