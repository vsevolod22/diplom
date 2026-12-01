import { useMemo } from 'react';
import type { MeetingDetails, MeetingRecordingAsset } from '../model/types';
import { MeetingVideoPlayer } from '../ui/MeetingVideoPlayer';

interface MeetingContentSectionProps {
  meeting: MeetingDetails;
  recording: MeetingRecordingAsset;
}

/**
 * Отрисовывает основной медиаконтент встречи на странице просмотра.
 * Принимает встречу и запись, возвращает JSX секции с плеером.
 */
export const MeetingContentSection = ({ meeting, recording }: MeetingContentSectionProps) => {
  const staticContent = useMemo(
    () => (
      <>
        <MeetingVideoPlayer recording={recording} className="w-full" />
      </>
    ),
    [recording],
  );

  return staticContent;
};
