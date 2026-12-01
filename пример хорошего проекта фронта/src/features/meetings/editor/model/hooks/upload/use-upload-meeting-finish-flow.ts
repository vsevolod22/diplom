import { useCallback } from 'react';

import { useMeetingEditorNavigation } from '../use-meeting-editor-navigation';

interface UseUploadMeetingFinishFlowOptions {
  /** Немедленный сброс локального состояния upload-сценария. */
  performImmediateReset: () => void;
}

/**
 * Хранит финальную ветку upload-сценария:
 * локальный сброс и переход либо к детали встречи, либо к списку встреч.
 */
export const useUploadMeetingFinishFlow = ({
  performImmediateReset,
}: UseUploadMeetingFinishFlowOptions) => {
  const { navigateToMeeting, navigateToMeetings } = useMeetingEditorNavigation();

  return useCallback(
    (targetMeetingId?: string | null) => {
      performImmediateReset();

      if (targetMeetingId) {
        navigateToMeeting(targetMeetingId);
        return;
      }

      navigateToMeetings();
    },
    [navigateToMeeting, navigateToMeetings, performImmediateReset],
  );
};
