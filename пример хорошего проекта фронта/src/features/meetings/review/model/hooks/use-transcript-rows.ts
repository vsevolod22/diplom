import { useCallback, useState } from 'react';

import type {
  MeetingSummaryResponse,
  MeetingTranscriptChunk,
  MeetingTranscriptRow,
} from '@/features/meetings/core';

import { flattenTranscriptChunks } from '../mappers/meeting-summary';

type TranscriptUpdates = Partial<Pick<MeetingTranscriptRow, 'speaker' | 'text'>>;

const resolveTranscriptBaseline = (summary?: MeetingSummaryResponse | null) => {
  const transcriptSource = summary?.transcribe ?? null;
  return {
    transcriptRows: flattenTranscriptChunks(transcriptSource),
    transcriptSource,
  };
};

export const useTranscriptRows = (summary?: MeetingSummaryResponse | null) => {
  const initialState = resolveTranscriptBaseline(summary);
  const [transcriptRows, setTranscriptRows] = useState<MeetingTranscriptRow[]>(initialState.transcriptRows);
  const [transcriptSource, setTranscriptSource] = useState<MeetingTranscriptChunk[] | null>(
    initialState.transcriptSource,
  );

  const onTranscriptChange = useCallback((rowId: string, updates: TranscriptUpdates) => {
    setTranscriptRows((currentRows) => {
      if (typeof updates.speaker === 'string') {
        const targetRow = currentRows.find((row) => row.id === rowId);
        const previousSpeaker = targetRow?.speaker;
        const nextSpeaker = updates.speaker;

        if (!previousSpeaker || previousSpeaker === nextSpeaker) {
          return currentRows.map((row) => (row.id === rowId ? { ...row, ...updates } : row));
        }

        return currentRows.map((row) => {
          if (row.speaker === previousSpeaker) {
            const updatedRow = { ...row, speaker: nextSpeaker };
            return row.id === rowId ? { ...updatedRow, ...updates } : updatedRow;
          }
          return row;
        });
      }

      return currentRows.map((row) => (row.id === rowId ? { ...row, ...updates } : row));
    });
  }, []);

  const applyTranscriptBaseline = useCallback((baseline?: MeetingSummaryResponse | null) => {
    const nextState = resolveTranscriptBaseline(baseline);
    setTranscriptRows(nextState.transcriptRows);
    setTranscriptSource(nextState.transcriptSource);
  }, []);

  return {
    transcriptRows,
    transcriptSource,
    onTranscriptChange,
    applyTranscriptBaseline,
  };
};
