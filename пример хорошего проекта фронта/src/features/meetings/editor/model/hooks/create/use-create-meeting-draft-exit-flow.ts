import { useCallback } from 'react';

import { useDraftMeetingGuard } from '../use-draft-meeting-guard';
import { useMeetingEditorNavigation } from '../use-meeting-editor-navigation';

interface UseCreateMeetingDraftExitFlowOptions {
  /** Черновик, полученный при входе в create-сценарий. */
  initialDraftId: string | null;
  /** Отложенный сброс локального состояния create-сценария. */
  scheduleReset: () => void;
}

/**
 * Инкапсулирует create-специфичную ветку выхода из черновика:
 * отмену, возврат назад и подтверждение удаления незавершенной встречи.
 */
export const useCreateMeetingDraftExitFlow = ({
  initialDraftId,
  scheduleReset,
}: UseCreateMeetingDraftExitFlowOptions) => {
  const { navigateBack, navigateToMeetings } = useMeetingEditorNavigation();

  /** Закрывает create-сценарий по кнопке отмены. */
  const performCancelNavigation = useCallback(() => {
    scheduleReset();
    navigateBack();
  }, [navigateBack, scheduleReset]);

  /** Возвращает пользователя назад с учетом сценарного сброса состояния. */
  const performBackNavigation = useCallback(() => {
    scheduleReset();
    navigateBack();
    navigateToMeetings();
  }, [navigateBack, navigateToMeetings, scheduleReset]);

  return useDraftMeetingGuard({
    initialDraftId,
    onCancelNavigation: performCancelNavigation,
    onBackNavigation: performBackNavigation,
  });
};
