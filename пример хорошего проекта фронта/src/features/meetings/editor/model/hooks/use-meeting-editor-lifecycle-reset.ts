import type { MeetingFormController } from '@/features/meetings/form';
import { useDeferredReset } from '@/shared/hooks';

import {
  useMeetingEditorCreateProjectDialog,
  useMeetingEditorParticipants,
} from '../context/meeting-editor-context';

interface UseMeetingEditorLifecycleResetProps {
  /** RHF-контроллер формы текущего editor-сценария. */
  form: MeetingFormController;
  /** Полный сброс flow-стора конкретного сценария. */
  resetFlow: () => void;
}

/**
 * Собирает общий клиентский сброс create/upload-сценариев в одном месте.
 * Сбрасывает форму, участников, диалог создания проекта и flow-состояние.
 */
export const useMeetingEditorLifecycleReset = ({
  form,
  resetFlow,
}: UseMeetingEditorLifecycleResetProps) => {
  const { resetParticipants } = useMeetingEditorParticipants();
  const { closeCreateProjectDialog } = useMeetingEditorCreateProjectDialog();

  return useDeferredReset(() => {
    form.reset();
    resetParticipants();
    closeCreateProjectDialog();
    resetFlow();
  });
};
