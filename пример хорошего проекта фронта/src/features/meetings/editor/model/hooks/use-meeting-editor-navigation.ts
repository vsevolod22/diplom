import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Общие переходы editor-сценариев.
 * Хранит маршруты рядом с feature и убирает их дублирование из create/upload.
 */
export const useMeetingEditorNavigation = () => {
  const navigate = useNavigate();

  /** Переходит на страницу сохраненной встречи. */
  const navigateToMeeting = useCallback(
    (meetingId: string) => {
      navigate(`/meetings/${meetingId}`, {
        replace: true,
        state: { preferProjectsBackNavigation: true },
      });
    },
    [navigate],
  );

  /** Переходит на список встреч. */
  const navigateToMeetings = useCallback(() => {
    navigate('/meetings');
  }, [navigate]);

  /** Делает шаг назад по истории браузера. */
  const navigateBack = useCallback(() => {
    navigate(-1);
  }, [navigate]);

  return {
    navigateBack,
    navigateToMeeting,
    navigateToMeetings,
  } as const;
};
