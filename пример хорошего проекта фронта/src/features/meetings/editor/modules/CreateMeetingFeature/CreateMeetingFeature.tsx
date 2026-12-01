import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { meetingDetailQueryOptions } from '@/features/meetings/core';
import { EditReviewDialog } from '@/features/meetings/review';
import { useMeetingForm } from '@/features/meetings/form';
import { UnsavedChangesDialog } from '@/shared/ui';

import {
  useMeetingEditorParticipants,
  useMeetingEditorProject,
} from '../../model/context/meeting-editor-context';
import { useCreateMeetingDraftExitFlow } from '../../model/hooks/create/use-create-meeting-draft-exit-flow';
import { useCreateMeetingReviewFlow } from '../../model/hooks/create/use-create-meeting-review-flow';
import { useMeetingEditorPrefill } from '../../model/hooks/use-meeting-editor-prefill';
import { useMeetingEditorLifecycleReset } from '../../model/hooks/use-meeting-editor-lifecycle-reset';
import { useCreateMeetingFlowStore } from '../../model/store/use-create-meeting-flow-store';
import {
  selectMeetingEditorEditingMeetingId,
  selectMeetingEditorIsReviewDialogOpen,
  selectMeetingEditorOpenReviewDialog,
  selectMeetingEditorReset,
  selectMeetingEditorSetEditingMeetingId,
  selectMeetingEditorSetReviewDialogOpen,
} from '../../model/store/selectors';
import { MeetingEditorPage } from '../MeetingEditorPage/MeetingEditorPage';

export interface CreateMeetingLocationState {
  /** Дата старта, переданная из соседнего сценария (например, из рекордера). */
  startDate?: Date;
  /** Черновой meetingId, если сценарий открыт для продолжения редактирования. */
  meetingId?: string | null;
  /** Предвыбранный проект. */
  projectId?: string | null;
  /** Предвыбранное название проекта. */
  projectTitle?: string | null;
}

interface CreateMeetingFeatureProps {
  /** RHF-контроллер формы встречи. */
  form: ReturnType<typeof useMeetingForm>;
  /** Состояние маршрута для prefill create-сценария. */
  locationState: CreateMeetingLocationState | null;
  /** `meetingId` черновика, переданный из рекордера. */
  meetingIdFromRecorder: string | null;
}

export const CreateMeetingFeature = ({
  form,
  locationState,
  meetingIdFromRecorder,
}: CreateMeetingFeatureProps) => {
  const { t } = useTranslation('meetings');

  const setEditingMeetingId = useCreateMeetingFlowStore(selectMeetingEditorSetEditingMeetingId);
  const editingMeetingId = useCreateMeetingFlowStore(selectMeetingEditorEditingMeetingId);
  const openReviewDialog = useCreateMeetingFlowStore(selectMeetingEditorOpenReviewDialog);
  const isReviewDialogOpen = useCreateMeetingFlowStore(selectMeetingEditorIsReviewDialogOpen);
  const setReviewDialogOpen = useCreateMeetingFlowStore(selectMeetingEditorSetReviewDialogOpen);
  const resetFlow = useCreateMeetingFlowStore(selectMeetingEditorReset);

  const { selectedProjectId } = useMeetingEditorProject();
  const { resetParticipants } = useMeetingEditorParticipants();

  useEffect(() => {
    setEditingMeetingId(meetingIdFromRecorder);
  }, [meetingIdFromRecorder, setEditingMeetingId]);

  useEffect(() => resetFlow, [resetFlow]);

  const meetingQuery = useQuery({
    ...meetingDetailQueryOptions(editingMeetingId ?? ''),
    enabled: Boolean(editingMeetingId),
  });

  const { scheduleReset, performImmediateReset } = useMeetingEditorLifecycleReset({ form, resetFlow });

  const { draftMeetingIdRef, requestCancel, requestBack, dialogProps, resetDraft } =
    useCreateMeetingDraftExitFlow({
      initialDraftId: meetingIdFromRecorder,
      scheduleReset,
    });

  const {
    open: isDraftDialogOpen,
    onConfirm: handleDraftDialogConfirm,
    onCancel: handleDraftDialogCancel,
    isProcessing: isDraftDeleting,
  } = dialogProps;

  useMeetingEditorPrefill({
    form,
    editingMeetingId,
    meetingQuery,
    locationState,
    onResetParticipants: resetParticipants,
    draftMeetingIdRef,
  });

  const { isSubmitting, submitErrorMessage, handleReviewSave, handleContinueWithoutSummary } =
    useCreateMeetingReviewFlow({
      form,
      editingMeetingId,
      setReviewDialogOpen,
      resetDraft,
      performImmediateReset,
    });

  return (
    <>
      <MeetingEditorPage
        form={form}
        title={editingMeetingId ? t('create_page.title_edit') : t('create_page.title_create')}
        onBack={requestBack}
        onCancel={requestCancel}
        onPrimaryAction={openReviewDialog}
        primaryActionText={
          editingMeetingId ? t('common.save', { ns: 'global' }) : t('common.next', { ns: 'global' })
        }
        submitErrorMessage={submitErrorMessage}
        isBusy={isSubmitting}
        isLoading={meetingQuery.isLoading}
      />
      <EditReviewDialog
        meetingId={editingMeetingId}
        projectId={selectedProjectId}
        open={isReviewDialogOpen}
        onOpenChange={setReviewDialogOpen}
        onSave={handleReviewSave}
        onContinueTooEarly={handleContinueWithoutSummary}
        isSaving={isSubmitting}
      />
      <UnsavedChangesDialog
        open={isDraftDialogOpen}
        onConfirm={handleDraftDialogConfirm}
        onCancel={handleDraftDialogCancel}
        isProcessing={isDraftDeleting}
        title={t('create_page.unsaved_dialog.title')}
        confirmLabel={t('common.yes', { ns: 'global' })}
        cancelLabel={t('common.no', { ns: 'global' })}
      />
    </>
  );
};
