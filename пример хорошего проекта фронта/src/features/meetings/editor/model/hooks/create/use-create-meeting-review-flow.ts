import { useCallback } from 'react';

import {
  useSubmitMeetingMutation,
  type CreateMeetingFormValues,
  type MeetingFormController,
} from '@/features/meetings/form';

import { useMeetingEditorParticipants } from '../../context/meeting-editor-context';
import { useMeetingEditorNavigation } from '../use-meeting-editor-navigation';

interface UseCreateMeetingReviewFlowOptions {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
  /** `meetingId` при редактировании существующей встречи. */
  editingMeetingId: string | null;
  /** Явно переключает видимость review-диалога. */
  setReviewDialogOpen: (open: boolean) => void;
  /** Очищает текущую ссылку на черновик после успешного сохранения. */
  resetDraft: () => void;
  /** Немедленный сброс локального состояния create-сценария. */
  performImmediateReset: () => void;
}

/**
 * Хранит create-специфичную review-ветку:
 * сохранение из review и ветку «продолжить без summary».
 */
export const useCreateMeetingReviewFlow = ({
  form,
  editingMeetingId,
  setReviewDialogOpen,
  resetDraft,
  performImmediateReset,
}: UseCreateMeetingReviewFlowOptions) => {
  const { navigateToMeeting } = useMeetingEditorNavigation();
  const { participants } = useMeetingEditorParticipants();

  /** Успешное сохранение встречи: сброс локального состояния и переход на детальную страницу. */
  const handleSubmitSuccess = useCallback(
    (meetingId: string) => {
      resetDraft();
      performImmediateReset();
      navigateToMeeting(meetingId);
    },
    [navigateToMeeting, performImmediateReset, resetDraft],
  );

  const { submitMeeting, isSubmitting, submitErrorMessage } = useSubmitMeetingMutation({
    participants,
    editingMeetingId,
    onSuccess: handleSubmitSuccess,
  });

  /** Сохраняет форму из review-диалога и закрывает его. */
  const handleReviewSave = useCallback(() => {
    void form.handleSubmit(async (formData: CreateMeetingFormValues) => {
      await submitMeeting(formData);
      setReviewDialogOpen(false);
    })();
  }, [form, setReviewDialogOpen, submitMeeting]);

  /** Ветка «продолжить без summary»: сохраняет и сразу ведет на страницу встречи. */
  const handleContinueWithoutSummary = useCallback(() => {
    void form.handleSubmit(async (formData: CreateMeetingFormValues) => {
      try {
        const meetingId = await submitMeeting(formData, { skipOnSuccess: true });
        resetDraft();
        performImmediateReset();
        navigateToMeeting(meetingId);
      } catch {
        // Ошибка уже отображена внутри мутации.
      }
    })();
  }, [form, navigateToMeeting, performImmediateReset, resetDraft, submitMeeting]);

  return {
    isSubmitting,
    submitErrorMessage,
    handleReviewSave,
    handleContinueWithoutSummary,
  } as const;
};
