const pad = (value: number) => value.toString().padStart(2, '0');

export const formatTranscriptTime = (value: number) => {
  if (!Number.isFinite(value) || value < 0) {
    return '00:00';
  }
  const totalSeconds = Math.floor(value);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [pad(minutes), pad(seconds)];
  if (hours > 0) {
    parts.unshift(pad(hours));
  }
  return parts.join(':');
};

export const formatTranscriptRange = (start?: number | null, end?: number | null) => {
  const safeStart = Number.isFinite(start) ? Number(start) : 0;
  const safeEnd = Number.isFinite(end) ? Number(end) : safeStart;
  return `${formatTranscriptTime(safeStart)} — ${formatTranscriptTime(safeEnd)}`;
};
