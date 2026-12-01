import { useCallback } from 'react';

import {
  useDeleteMeeting,
  useUpdateMeeting,
} from '@/features/meetings/core';
import {
  useSubmitMeetingMutation,
  parseMeetingBaseUpdatePayload,
  type CreateMeetingFormValues,
  type MeetingFormController,
} from '@/features/meetings/form';

import {
  useUploadMeetingFile,
  type UploadMeetingFileOptions,
} from '@/features/meetings/media';
import { useMeetingEditorParticipants } from '../../context/meeting-editor-context';
import { useUploadMeetingFlowStore } from '../../store/use-upload-meeting-flow-store';
import {
  selectMeetingEditorOpenReviewDialog,
  selectMeetingEditorSetEditingMeetingId,
  selectUploadMeetingClearSkipUnsavedPrompt,
  selectUploadMeetingMarkSkipUnsavedPrompt,
} from '../../store/selectors';

interface UseUploadMeetingReviewFlowOptions {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
  /** Идентификатор редактируемой встречи в upload-сценарии. */
  editingMeetingId: string | null;
  /** Явно переключает видимость review-диалога. */
  setReviewDialogOpen: (open: boolean) => void;
  /** Открывает диалог подтверждения удаления черновика. */
  setUnsavedDialogOpen: (open: boolean) => void;
  /** Завершает upload-сценарий и выполняет финальную навигацию. */
  finishFlow: (targetMeetingId?: string | null) => void;
}

/**
 * Инкапсулирует review-ветку upload-сценария:
 * открытие review после save+upload, сохранение из review и ветку завершения без summary.
 */
export const useUploadMeetingReviewFlow = ({
  form,
  editingMeetingId,
  setReviewDialogOpen,
  setUnsavedDialogOpen,
  finishFlow,
}: UseUploadMeetingReviewFlowOptions) => {
  const { updateMeetingAsync } = useUpdateMeeting();
  const { deleteMeetingAsync } = useDeleteMeeting();
  const {
    uploadMeetingFileAsync,
    isPending: isUploadPending,
    errorMessage: uploadErrorMessage,
  } = useUploadMeetingFile();
  const { participants } = useMeetingEditorParticipants();

  const setEditingMeetingId = useUploadMeetingFlowStore(selectMeetingEditorSetEditingMeetingId);
  const openReviewDialog = useUploadMeetingFlowStore(selectMeetingEditorOpenReviewDialog);
  const markSkipUnsavedPrompt = useUploadMeetingFlowStore(selectUploadMeetingMarkSkipUnsavedPrompt);
  const clearSkipUnsavedPrompt = useUploadMeetingFlowStore(selectUploadMeetingClearSkipUnsavedPrompt);

  /** После успешного save+upload переводит сценарий в review-режим. */
  const handleSubmitSuccess = useCallback(
    (meetingId: string) => {
      setEditingMeetingId(meetingId);
      openReviewDialog();
      // После успешного сохранения очищаем поле файла, чтобы пользователь явно выбрал новый файл.
      form.setValue('file', null);
    },
    [form, openReviewDialog, setEditingMeetingId],
  );

  type UploadMeetingSubmitOptions = Omit<UploadMeetingFileOptions, 'meetingId'>;

  const executeUploadAfterSave = useCallback(
    async (meetingId: string, options: UploadMeetingSubmitOptions) => {
      await uploadMeetingFileAsync({
        meetingId,
        ...options,
      });
    },
    [uploadMeetingFileAsync],
  );

  const rollbackUploadDraft = useCallback(
    async (meetingId: string, _options: UploadMeetingSubmitOptions, context: { isNewMeeting: boolean }) => {
      if (!context.isNewMeeting) {
        return;
      }

      await deleteMeetingAsync(meetingId).catch(() => undefined);
    },
    [deleteMeetingAsync],
  );

  const { submitMeeting, isSubmitting, submitErrorMessage } =
    useSubmitMeetingMutation<UploadMeetingSubmitOptions>({
      participants,
      editingMeetingId,
      onSuccess: handleSubmitSuccess,
      followUp: {
        execute: executeUploadAfterSave,
        rollback: rollbackUploadDraft,
        isPending: isUploadPending,
        errorMessage: uploadErrorMessage,
      },
    });

  /** Обрабатывает закрытие/открытие review-диалога с учетом guard-логики черновика. */
  const handleReviewDialogOpenChange = useCallback(
    (open: boolean) => {
      setReviewDialogOpen(open);

      if (open) {
        return;
      }

      const shouldSkipUnsavedPrompt =
        useUploadMeetingFlowStore.getState().skipUnsavedPrompt;

      if (shouldSkipUnsavedPrompt) {
        clearSkipUnsavedPrompt();
        finishFlow(editingMeetingId);
        return;
      }

      if (editingMeetingId) {
        setUnsavedDialogOpen(true);
      }
    },
    [
      clearSkipUnsavedPrompt,
      editingMeetingId,
      finishFlow,
      setReviewDialogOpen,
      setUnsavedDialogOpen,
    ],
  );

  /** Завершает review-ветку без удаления черновика и ведет на страницу встречи. */
  const handleReviewSave = useCallback(() => {
    markSkipUnsavedPrompt();
    handleReviewDialogOpenChange(false);
  }, [handleReviewDialogOpenChange, markSkipUnsavedPrompt]);

  /** Ветка «продолжить слишком рано»: сохраняет базовые поля и завершает поток без summary. */
  const handleContinueTooEarly = useCallback(() => {
    if (!editingMeetingId) {
      return;
    }

    void form.handleSubmit(async (formData: CreateMeetingFormValues) => {
      try {
        await updateMeetingAsync(editingMeetingId, parseMeetingBaseUpdatePayload(formData));
      } catch {
        return;
      }

      finishFlow(editingMeetingId);
    })();
  }, [editingMeetingId, finishFlow, form, updateMeetingAsync]);

  return {
    submitMeeting,
    isSubmitting,
    submitErrorMessage,
    handleReviewDialogOpenChange,
    handleReviewSave,
    handleContinueTooEarly,
  } as const;
};
