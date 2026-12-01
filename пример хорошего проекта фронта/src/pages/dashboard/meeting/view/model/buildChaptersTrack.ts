import { MeetingRecordingChapter } from './types';

export const buildChaptersTrack = (chapters: MeetingRecordingChapter[]) => {
  const sorted = chapters.slice().sort((a, b) => a.timeInSeconds - b.timeInSeconds);
  const lines = ['WEBVTT', ''];

  sorted.forEach((chapter, index) => {
    const start = formatTimestamp(chapter.timeInSeconds);
    const next = sorted[index + 1];
    const end = formatTimestamp((next?.timeInSeconds ?? chapter.timeInSeconds + 60) - 0.001);
    lines.push(`${start} --> ${end}`);
    lines.push(chapter.label || `Chapter ${index + 1}`);
    lines.push('');
  });

  return lines.join('\n');
};

const formatTimestamp = (seconds: number) => {
  const safeSeconds = Math.max(seconds, 0);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = Math.floor(safeSeconds % 60);
  const millis = Math.floor((safeSeconds - Math.floor(safeSeconds)) * 1000);

  const pad = (value: number, length = 2) => value.toString().padStart(length, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}.${pad(millis, 3)}`;
};
