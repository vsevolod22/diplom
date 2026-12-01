import type { TFunction } from 'i18next';
import type { MeetingRecordingAsset } from './types';

export { getParticipantsBadgeText } from '@/features/meetings';

export const MEETING_RECORDING_PLACEHOLDER: MeetingRecordingAsset = {
  title: '',
  description: '',
  durationLabel: '42:17',
  poster: undefined,
  downloadUrl:
    'https://storage.yandexcloud.net/auto-brief-1/meetings/019a9244-6d64-7aac-8e0c-a7b57faae660/019a9244-7140-7a3c-83f7-748b16108387.mp4',
  source: {
    src: 'https://www.diceui.com/assets/lofi.mp3',
    type: 'audio/mp3',
  },
  chapters: [
    { id: 'intro', label: '', timeInSeconds: 0 },
    { id: 'context', label: '', timeInSeconds: 3 },
    { id: 'metrics', label: '', timeInSeconds: 6 },
    { id: 'demo', label: '', timeInSeconds: 9 },
    { id: 'qa', label: '', timeInSeconds: 12 },
    { id: 'wrap', label: '', timeInSeconds: 14 },
  ],
  // captions: [
  //   {
  //     src: 'https://bitdash-a.akamaihd.net/content/sintel/subtitles/subtitles_en.vtt',
  //     label: 'English',
  //     srclang: 'en',
  //     kind: 'subtitles',
  //     default: true,
  //   },
  // ],
};

export const buildMeetingRecordingPlaceholder = (t: TFunction<'meetings'>): MeetingRecordingAsset => ({
  ...MEETING_RECORDING_PLACEHOLDER,
  description: '',
  chapters: [],
});
