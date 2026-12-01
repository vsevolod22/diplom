import {
  computeEditReviewTabsState,
  normalizeEditReviewTabValue,
  resolveEditReviewQuoteHighlightState,
  resolveQuoteNavigationRequest,
} from '@/features/meetings/review/model/edit-review-tabs-state';

describe('edit-review-tabs-state', () => {
  it('normalizes active tab values with summary fallback', () => {
    expect(normalizeEditReviewTabValue('summary')).toBe('summary');
    expect(normalizeEditReviewTabValue('transcript')).toBe('transcript');
    expect(normalizeEditReviewTabValue('todo')).toBe('todo');
    expect(normalizeEditReviewTabValue('unexpected')).toBe('summary');
    expect(normalizeEditReviewTabValue('unexpected', 'todo')).toBe('todo');
  });

  it('computes edit-review permissions and loading state', () => {
    expect(
      computeEditReviewTabsState({
        canEdit: true,
        allowEditing: true,
        allowSummaryEditing: false,
        isEditing: true,
        forceEditing: false,
        isLoadingSummary: true,
        transcriptRowsCount: 0,
      }),
    ).toEqual({
      hasEditPermission: true,
      effectiveIsEditing: true,
      summaryEditingEnabled: false,
      mutationEnabled: true,
      transcriptLoading: true,
    });

    expect(
      computeEditReviewTabsState({
        canEdit: false,
        allowEditing: true,
        allowSummaryEditing: undefined,
        isEditing: false,
        forceEditing: true,
        isLoadingSummary: false,
        transcriptRowsCount: 2,
      }),
    ).toEqual({
      hasEditPermission: false,
      effectiveIsEditing: true,
      summaryEditingEnabled: false,
      mutationEnabled: false,
      transcriptLoading: false,
    });
  });

  it('derives quote highlight state for transcript and todo sources', () => {
    expect(
      resolveEditReviewQuoteHighlightState({
        text: 'Quote from transcript',
        source: { tab: 'transcript', blockId: 'transcript-row-1' },
      }),
    ).toEqual({
      highlightedTab: 'transcript',
      highlightedBlockId: 'transcript-row-1',
      transcriptHighlightedText: 'Quote from transcript',
      todoHighlightedId: null,
      transcriptHighlightedId: 'transcript-row-1',
    });

    expect(
      resolveEditReviewQuoteHighlightState({
        text: 'Todo quote',
        source: { tab: 'todo', blockId: 'todo-4' },
      }),
    ).toEqual({
      highlightedTab: 'todo',
      highlightedBlockId: 'todo-4',
      transcriptHighlightedText: null,
      todoHighlightedId: 'todo-4',
      transcriptHighlightedId: null,
    });
  });

  it('creates navigation request only for new navigation tokens', () => {
    expect(
      resolveQuoteNavigationRequest({
        highlightedQuote: {
          text: 'S',
          source: { tab: 'summary', blockId: 'summary-block-1' },
        },
        quoteNavigationToken: undefined,
        lastNavigationToken: null,
      }),
    ).toBeNull();

    expect(
      resolveQuoteNavigationRequest({
        highlightedQuote: {
          text: 'T',
          source: { tab: 'transcript', blockId: 'row-2' },
        },
        quoteNavigationToken: 4,
        lastNavigationToken: 4,
      }),
    ).toBeNull();

    expect(
      resolveQuoteNavigationRequest({
        highlightedQuote: {
          text: 'T',
          source: { tab: 'transcript', blockId: 'row-2' },
        },
        quoteNavigationToken: 5,
        lastNavigationToken: 4,
      }),
    ).toEqual({
      tab: 'transcript',
      blockId: 'row-2',
      token: 5,
    });
  });
});
