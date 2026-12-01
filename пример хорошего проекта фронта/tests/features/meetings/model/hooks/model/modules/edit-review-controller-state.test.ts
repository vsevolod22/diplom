import {
  buildTranscriptBaselineState,
  normalizeEditReviewFormValues,
  resolveSummaryBaseline,
} from '@/features/meetings/review/edit-review-controller-state';
import type { EditReviewFormValues } from '@/features/meetings/review/edit-review-form.control';
import type { MeetingSummaryResponse } from '@/features/meetings/core';

describe('edit-review-controller-state', () => {
  it('normalizes form values to guaranteed todo array', () => {
    const validValues: EditReviewFormValues = {
      to_do: [
        {
          content: 'Write summary',
          due: null,
          priority: 'medium',
          tags: [],
          assignee_ids: [],
          assignee_users: [],
        },
      ],
    };
    expect(normalizeEditReviewFormValues(validValues)).toEqual(validValues);

    const invalidValues = { to_do: null } as unknown as EditReviewFormValues;
    expect(normalizeEditReviewFormValues(invalidValues)).toEqual({ to_do: [] });
  });

  it('resolves summary baseline from cache first, then store fallback', () => {
    const cached: MeetingSummaryResponse = { contain: '\ncached' };
    const store: MeetingSummaryResponse = { contain: '\nstore' };

    expect(resolveSummaryBaseline(cached, store)).toBe(cached);
    expect(resolveSummaryBaseline(undefined, store)).toBe(store);
    expect(resolveSummaryBaseline(null, null)).toBeNull();
  });

  it('builds transcript baseline state from summary transcribe chunks', () => {
    const baseline: MeetingSummaryResponse = {
      transcribe: [
        {
          chunk_number: 3,
          texts: [
            {
              speaker: 2,
              start: 1.25,
              end: 2.75,
              text: 'Discuss milestones',
            },
          ],
        },
      ],
    };

    const state = buildTranscriptBaselineState(baseline);
    expect(state.chunks).toEqual(baseline.transcribe);
    expect(state.rows).toEqual([
      {
        id: '3-0-1250',
        chunkNumber: 3,
        speaker: 'Спикер 2',
        start: 1.25,
        end: 2.75,
        text: 'Discuss milestones',
      },
    ]);

    expect(buildTranscriptBaselineState(null)).toEqual({
      chunks: null,
      rows: [],
    });
  });
});
