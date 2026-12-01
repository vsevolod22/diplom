import { useCallback, useEffect } from 'react';
import { useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { useCurrentUser } from '@/features/auth';
import { EditReviewDialog } from '@/features/meetings/review';
import { useMeetingForm } from '@/features/meetings/form';
import { UnsavedChangesDialog } from '@/shared/ui';

import { useMeetingEditorProject } from '../../model/context/meeting-editor-context';
import { useMeetingEditorLifecycleReset } from '../../model/hooks/use-meeting-editor-lifecycle-reset';
import { useMeetingEditorNavigation } from '../../model/hooks/use-meeting-editor-navigation';
import { useUploadMeetingFinishFlow } from '../../model/hooks/upload/use-upload-meeting-finish-flow';
import { useUploadMeetingPrefill } from '../../model/hooks/upload/use-upload-meeting-prefill';
import { useUploadMeetingReviewFlow } from '../../model/hooks/upload/use-upload-meeting-review-flow';
import { useUploadMeetingSubmit } from '../../model/hooks/upload/use-upload-meeting-submit';
import { useUploadMeetingUnsavedFlow } from '../../model/hooks/upload/use-upload-meeting-unsaved-flow';
import { useUploadMeetingFlowStore } from '../../model/store/use-upload-meeting-flow-store';
import {
  selectMeetingEditorEditingMeetingId,
  selectMeetingEditorIsReviewDialogOpen,
  selectMeetingEditorReset,
  selectMeetingEditorSetReviewDialogOpen,
  selectUploadMeetingIsUnsavedDialogOpen,
  selectUploadMeetingIsUploadDialogOpen,
  selectUploadMeetingOpenUploadDialog,
  selectUploadMeetingSetUnsavedDialogOpen,
  selectUploadMeetingSetUploadDialogOpen,
} from '../../model/store/selectors';
import { MeetingEditorPage } from '../MeetingEditorPage/MeetingEditorPage';
import { ProcessingDialog } from '../../ui/ProcessingDialog';
import { UploadMeetingDialog } from '../UploadMeetingDialog/UploadMeetingDialog';
import { UploadMeetingAttachFileButton } from './ui/UploadMeetingAttachFileButton';

export interface UploadMeetingLocationState {
  /** Предвыбранный проект из маршрута. */
  projectId?: string | null;
  /** Предвыбранное название проекта из маршрута. */
  projectTitle?: string | null;
}

/**
 * Главный feature-компонент upload-сценария встречи.
 * Оркестрирует сохранение формы, загрузку файла и шаг review.
 */
interface UploadMeetingFeatureProps {
  /** RHF-контроллер формы встречи. */
  form: ReturnType<typeof useMeetingForm>;
  /** Состояние маршрута для prefill upload-сценария. */
  locationState: UploadMeetingLocationState | null;
}

export const UploadMeetingFeature = ({ form, locationState }: UploadMeetingFeatureProps) => {
  const { t } = useTranslation('meetings');
  const { user } = useCurrentUser();
  const { navigateBack } = useMeetingEditorNavigation();

  const editingMeetingId = useUploadMeetingFlowStore(selectMeetingEditorEditingMeetingId);
  const isReviewDialogOpen = useUploadMeetingFlowStore(selectMeetingEditorIsReviewDialogOpen);
  const setReviewDialogOpen = useUploadMeetingFlowStore(selectMeetingEditorSetReviewDialogOpen);
  const isUploadDialogOpen = useUploadMeetingFlowStore(selectUploadMeetingIsUploadDialogOpen);
  const setUploadDialogOpen = useUploadMeetingFlowStore(selectUploadMeetingSetUploadDialogOpen);
  const openUploadDialog = useUploadMeetingFlowStore(selectUploadMeetingOpenUploadDialog);
  const isUnsavedDialogOpen = useUploadMeetingFlowStore(selectUploadMeetingIsUnsavedDialogOpen);
  const setUnsavedDialogOpen = useUploadMeetingFlowStore(selectUploadMeetingSetUnsavedDialogOpen);
  const resetFlow = useUploadMeetingFlowStore(selectMeetingEditorReset);

  const { selectedProjectId } = useMeetingEditorProject();

  const meetingUploadFile = useWatch({
    control: form.control,
    name: 'file',
    defaultValue: form.getValues('file'),
  });

  useEffect(() => resetFlow, [resetFlow]);

  useUploadMeetingPrefill({ form, locationState });

  const { scheduleReset, performImmediateReset } = useMeetingEditorLifecycleReset({ form, resetFlow });
  const finishFlow = useUploadMeetingFinishFlow({ performImmediateReset });

  /** Возвращает пользователя назад с предварительным сбросом локального сценарного состояния. */
  const handleNavigateBack = useCallback(() => {
    scheduleReset();
    navigateBack();
  }, [navigateBack, scheduleReset]);

  const {
    submitMeeting,
    isSubmitting,
    submitErrorMessage,
    handleReviewDialogOpenChange,
    handleReviewSave,
    handleContinueTooEarly,
  } = useUploadMeetingReviewFlow({
    form,
    editingMeetingId,
    setReviewDialogOpen,
    setUnsavedDialogOpen,
    finishFlow,
  });

  const handleUploadMeeting = useUploadMeetingSubmit({
    handleSubmit: form.handleSubmit,
    meetingUploadFile,
    userId: user?.id,
    submitMeeting,
  });

  const { handleUnsavedConfirm, handleUnsavedCancel, isDeletingMeeting } = useUploadMeetingUnsavedFlow({
    editingMeetingId,
    finishFlow,
    setUnsavedDialogOpen,
    setReviewDialogOpen,
    deleteFailMessage: t('view.upload.toast.delete_fail'),
  });

  /** Синхронизирует выбранный файл из диалога с RHF-полем `file`. */
  const handleUploadFileChange = useCallback(
    (file: File | null) => {
      form.setValue('file', file, {
        shouldDirty: true,
        shouldValidate: true,
      });
    },
    [form],
  );

  const isFileAttached = Boolean(meetingUploadFile);

  return (
    <>
      <MeetingEditorPage
        form={form}
        title={editingMeetingId ? t('view.upload.heading_edit') : t('view.upload.heading_create')}
        onBack={handleNavigateBack}
        onCancel={handleNavigateBack}
        onPrimaryAction={handleUploadMeeting}
        primaryActionText={t('view.upload.primary_action')}
        submitErrorMessage={submitErrorMessage}
        isBusy={isSubmitting}
        primaryActionDisabled={!isFileAttached}
        ignoreBusyParticipantsLoading
        headerActions={
          <UploadMeetingAttachFileButton isFileAttached={isFileAttached} onClick={openUploadDialog} />
        }
      />
      <UploadMeetingDialog
        open={isUploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        value={meetingUploadFile}
        onChange={handleUploadFileChange}
      />
      <EditReviewDialog
        meetingId={editingMeetingId}
        projectId={selectedProjectId}
        open={isReviewDialogOpen}
        onOpenChange={handleReviewDialogOpenChange}
        onSave={handleReviewSave}
        onContinueTooEarly={handleContinueTooEarly}
        isSaving={isSubmitting}
      />
      <UnsavedChangesDialog
        open={isUnsavedDialogOpen}
        onConfirm={handleUnsavedConfirm}
        onCancel={handleUnsavedCancel}
        isProcessing={isDeletingMeeting}
        title={t('view.upload.unsaved.title')}
        confirmLabel={t('view.upload.unsaved.confirm')}
        cancelLabel={t('view.upload.unsaved.cancel')}
      />
      <ProcessingDialog open={isSubmitting} />
    </>
  );
};
