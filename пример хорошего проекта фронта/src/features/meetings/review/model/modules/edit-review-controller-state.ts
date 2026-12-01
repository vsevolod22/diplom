import type {
  MeetingSummaryResponse,
  MeetingTranscriptChunk,
  MeetingTranscriptRow,
} from '@/features/meetings/core';
import { flattenTranscriptChunks } from '../mappers/meeting-summary';
import type { EditReviewFormValues } from '../form/edit-review-form.control';

export interface TranscriptBaselineState {
  chunks: MeetingTranscriptChunk[] | null;
  rows: MeetingTranscriptRow[];
}

export const normalizeEditReviewFormValues = (values: EditReviewFormValues): EditReviewFormValues => ({
  ...values,
  to_do: Array.isArray(values.to_do) ? values.to_do : [],
});

export const buildTranscriptBaselineState = (
  baseline?: MeetingSummaryResponse | null,
): TranscriptBaselineState => {
  const chunks = baseline?.transcribe ?? null;
  return {
    chunks,
    rows: flattenTranscriptChunks(chunks),
  };
};
