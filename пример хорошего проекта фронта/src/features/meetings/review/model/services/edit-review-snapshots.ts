import type {
  MeetingSummaryResponse,
  MeetingTranscriptChunk,
  MeetingTranscriptRow,
} from '@/features/meetings/core';
import { normalizeMeetingSummaryContainSnapshot } from '@/features/meetings/core';
import {
  blocksFromSummary,
  buildSummaryPayload,
  extractSummaryFromBlocks,
  mapResponseToFormValues,
  type EditReviewFormValues,
} from '../form/edit-review-form.control';
import { flattenTranscriptChunks, groupTranscriptRows } from '../mappers/meeting-summary';

type EditorAdapter = {
  document: unknown;
  replaceBlocks: (blocksToRemove: never, blocksToInsert: never) => unknown;
  onChange: (listener: () => void) => () => void;
};

export const serializeSummarySnapshot = (
  data?: Pick<MeetingSummaryResponse, 'contain' | 'summary'> | null,
) => {
  const contain = normalizeMeetingSummaryContainSnapshot(data?.contain);
  const summaryText = (data?.summary ?? '').trim();
  return JSON.stringify({ contain, summary: summaryText || null });
};

export const serializeTranscriptRows = (rows: MeetingTranscriptRow[]) =>
  JSON.stringify(
    rows.map((row) => ({
      speaker: row.speaker,
      start: row.start,
      end: row.end,
      text: row.text,
      chunkNumber: row.chunkNumber,
    })),
  );

export const computeSummarySnapshot = (editor?: EditorAdapter | null) => {
  if (!editor) {
    return serializeSummarySnapshot(null);
  }
  const extracted = extractSummaryFromBlocks(editor.document as unknown as never);
  return serializeSummarySnapshot({ contain: extracted.contain, summary: extracted.summary });
};

export const resetSummaryFromBaseline = (
  editor: EditorAdapter | null,
  baseline?: MeetingSummaryResponse | null,
) => {
  if (!editor) {
    return;
  }
  editor.replaceBlocks(editor.document as unknown as never, blocksFromSummary(baseline) as unknown as never);
};

export const groupTranscriptForSubmit = (
  rows: MeetingTranscriptRow[],
  source: MeetingTranscriptChunk[] | null,
) => groupTranscriptRows(rows, source);

export const flattenBaselineTranscript = (baseline?: MeetingSummaryResponse | null) =>
  flattenTranscriptChunks(baseline?.transcribe ?? null);

export const mapBaselineToForm = (baseline?: MeetingSummaryResponse | null) =>
  mapResponseToFormValues(baseline);

export const buildSummaryRequestPayload = (
  values: EditReviewFormValues,
  editor: EditorAdapter,
  transcriptPayload: ReturnType<typeof groupTranscriptRows> | null,
) => buildSummaryPayload(values, editor.document as unknown as never, transcriptPayload);
