import type { MeetingCommentQuote } from '@/features/meetings/comments';
import type { TabValue } from '../types/edit-review';

interface ComputeEditReviewTabsStateParams {
  canEdit: boolean;
  allowEditing: boolean;
  allowSummaryEditing?: boolean;
  isEditing: boolean;
  forceEditing: boolean;
  isLoadingSummary: boolean;
  transcriptRowsCount: number;
}

export interface EditReviewTabsState {
  hasEditPermission: boolean;
  effectiveIsEditing: boolean;
  summaryEditingEnabled: boolean;
  mutationEnabled: boolean;
  transcriptLoading: boolean;
}

export interface EditReviewQuoteHighlightState {
  highlightedTab: TabValue | null;
  highlightedBlockId: string | null;
  transcriptHighlightedText: string | null;
  todoHighlightedId: string | null;
  transcriptHighlightedId: string | null;
}

export interface EditReviewQuoteNavigationRequest {
  tab: TabValue;
  blockId: string | null;
  token: number;
}

const normalizeOptionalEditReviewTabValue = (value?: string | null): TabValue | null => {
  if (value === 'summary' || value === 'transcript' || value === 'todo') {
    return value;
  }
  return null;
};

export const normalizeEditReviewTabValue = (
  value?: string | null,
  fallback: TabValue = 'summary',
): TabValue => {
  if (value === 'summary' || value === 'transcript' || value === 'todo') {
    return value;
  }
  return fallback;
};

export const computeEditReviewTabsState = ({
  canEdit,
  allowEditing,
  allowSummaryEditing,
  isEditing,
  forceEditing,
  isLoadingSummary,
  transcriptRowsCount,
}: ComputeEditReviewTabsStateParams): EditReviewTabsState => {
  const summaryAllowed = allowSummaryEditing ?? allowEditing;
  const hasEditPermission = canEdit && allowEditing;
  const effectiveIsEditing = forceEditing || isEditing;
  const mutationEnabled = hasEditPermission && effectiveIsEditing;
  const summaryEditingEnabled = canEdit && summaryAllowed;
  const transcriptLoading = isLoadingSummary && transcriptRowsCount === 0;

  return {
    hasEditPermission,
    effectiveIsEditing,
    summaryEditingEnabled,
    mutationEnabled,
    transcriptLoading,
  };
};

export const resolveEditReviewQuoteHighlightState = (
  highlightedQuote?: MeetingCommentQuote | null,
): EditReviewQuoteHighlightState => {
  const normalizedHighlightedTab = normalizeOptionalEditReviewTabValue(highlightedQuote?.source?.tab);
  const highlightedBlockId = highlightedQuote?.source?.blockId ?? null;

  return {
    highlightedTab: normalizedHighlightedTab,
    highlightedBlockId,
    transcriptHighlightedText:
      normalizedHighlightedTab === 'transcript' ? (highlightedQuote?.text ?? null) : null,
    todoHighlightedId: normalizedHighlightedTab === 'todo' ? highlightedBlockId : null,
    transcriptHighlightedId: normalizedHighlightedTab === 'transcript' ? highlightedBlockId : null,
  };
};

export const resolveQuoteNavigationRequest = ({
  highlightedQuote,
  quoteNavigationToken,
  lastNavigationToken,
}: {
  highlightedQuote?: MeetingCommentQuote | null;
  quoteNavigationToken?: number;
  lastNavigationToken: number | null;
}): EditReviewQuoteNavigationRequest | null => {
  if (!highlightedQuote?.source || !quoteNavigationToken || lastNavigationToken === quoteNavigationToken) {
    return null;
  }

  const tab = normalizeEditReviewTabValue(highlightedQuote.source.tab);
  return {
    tab,
    blockId: highlightedQuote.source.blockId ?? null,
    token: quoteNavigationToken,
  };
};
