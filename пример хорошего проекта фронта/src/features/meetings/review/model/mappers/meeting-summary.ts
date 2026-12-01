import type { MeetingTranscriptChunk, MeetingTranscriptRow } from '@/features/meetings/core';

const buildRowId = (chunkNumber: number, index: number, start: number) =>
  `${chunkNumber}-${index}-${Number.isFinite(start) ? Math.round(start * 1000) : '0'}`;

export const flattenTranscriptChunks = (chunks?: MeetingTranscriptChunk[] | null): MeetingTranscriptRow[] => {
  if (!Array.isArray(chunks)) {
    return [];
  }

  const rows: MeetingTranscriptRow[] = [];

  chunks.forEach((chunk, chunkIndex) => {
    const chunkNumber = Number.isFinite(chunk?.chunk_number) ? Number(chunk.chunk_number) : chunkIndex;
    const texts = Array.isArray(chunk?.texts) ? chunk.texts : [];
    texts.forEach((item, textIndex) => {
      const start = typeof item?.start === 'number' ? item.start : 0;
      const end = typeof item?.end === 'number' ? item.end : start;
      const speakerRaw = item?.speaker;
      const speaker =
        typeof speakerRaw === 'number'
          ? `Спикер ${speakerRaw}`
          : typeof speakerRaw === 'string' && speakerRaw.trim()
            ? speakerRaw
            : 'Спикер';
      const text = typeof item?.text === 'string' ? item.text : '';
      rows.push({
        id: buildRowId(chunkNumber, textIndex, start),
        chunkNumber,
        speaker,
        start,
        end,
        text,
      });
    });
  });

  return rows;
};

export const groupTranscriptRows = (
  rows: MeetingTranscriptRow[],
  sourceChunks?: MeetingTranscriptChunk[] | null,
): MeetingTranscriptChunk[] => {
  if (!rows.length) {
    return [];
  }

  const chunkMeta = new Map<number, MeetingTranscriptChunk>();
  if (Array.isArray(sourceChunks)) {
    sourceChunks.forEach((chunk) => {
      const chunkNumber = Number.isFinite(chunk?.chunk_number) ? Number(chunk.chunk_number) : 0;
      if (!chunkMeta.has(chunkNumber)) {
        chunkMeta.set(chunkNumber, {
          chunk_number: chunkNumber,
          start_time_ms: chunk?.start_time_ms ?? null,
          duration_ms: chunk?.duration_ms ?? null,
          texts: [],
        });
      }
    });
  }

  rows.forEach((row) => {
    const chunkNumber = Number.isFinite(row.chunkNumber) ? row.chunkNumber : 0;
    const targetChunk =
      chunkMeta.get(chunkNumber) ??
      chunkMeta.set(chunkNumber, { chunk_number: chunkNumber, texts: [] }).get(chunkNumber)!;
    targetChunk.texts.push({
      speaker: row.speaker,
      start: row.start,
      end: row.end,
      text: row.text,
    });
  });

  return Array.from(chunkMeta.values())
    .map((chunk) => ({
      ...chunk,
      texts: chunk.texts.filter((text) => typeof text.text === 'string'),
    }))
    .filter((chunk) => chunk.texts.length > 0)
    .sort((a, b) => a.chunk_number - b.chunk_number);
};
