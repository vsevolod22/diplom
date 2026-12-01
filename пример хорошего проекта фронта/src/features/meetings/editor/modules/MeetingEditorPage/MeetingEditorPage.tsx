import type { ReactNode } from 'react';

import { useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { ParticipantsManager } from '@/features/participants';
import { CreateProjectDialog } from '@/features/projects';
import type { MeetingFormController } from '@/features/meetings/form';
import {
  MeetingBasicInfo,
  MeetingFormActions,
  MeetingFormPage,
  MeetingFormPageBody,
  MeetingFormPageSkeleton,
  MeetingFormSubmitError,
} from '@/features/meetings/form';

import {
  useMeetingEditorCreateProjectDialog,
  useMeetingEditorParticipantSources,
  useMeetingEditorParticipants,
  useMeetingEditorProject,
} from '../../model/context/meeting-editor-context';

interface MeetingEditorPageProps {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
  /** Заголовок страницы редактора. */
  title: string;
  /** Навигация назад из сценария. */
  onBack: () => void;
  /** Отмена текущего сценария. */
  onCancel: () => void;
  /** Основное действие сценария. */
  onPrimaryAction: () => void;
  /** Текст основной кнопки. */
  primaryActionText: string;
  /** Ошибка отправки формы. */
  submitErrorMessage?: string;
  /** Глобальное состояние занятости сценария. */
  isBusy: boolean;
  /** Дополнительная блокировка основной кнопки. */
  primaryActionDisabled?: boolean;
  /** Игнорировать ли `isBusy` при расчете загрузки участников. */
  ignoreBusyParticipantsLoading?: boolean;
  /** Внешние кнопки в заголовке страницы. */
  headerActions?: ReactNode;
  /** Дополнительная загрузка сценария поверх загрузки проектов. */
  isLoading?: boolean;
}

/**
 * Общая поверхность редактора встречи для create и upload:
 * шапка, базовая форма, участники, действия и диалог создания проекта.
 */
export const MeetingEditorPage = ({
  form,
  title,
  onBack,
  onCancel,
  onPrimaryAction,
  primaryActionText,
  submitErrorMessage,
  isBusy,
  primaryActionDisabled = false,
  ignoreBusyParticipantsLoading = false,
  headerActions,
  isLoading = false,
}: MeetingEditorPageProps) => {
  const { t } = useTranslation('meetings');
  const { errors, isValid } = useFormState({ control: form.control });

  const { projectOptions, isProjectsLoading, selectedProjectId, selectedProject, handleProjectSelect } =
    useMeetingEditorProject();

  const { openCreateProjectDialog, createProjectDialogProps } = useMeetingEditorCreateProjectDialog();

  const { currentUserId, isProjectUsersLoading, isCompanyUsersLoading } =
    useMeetingEditorParticipantSources();

  const {
    participants,
    handleSearchParticipants,
    handleAddParticipant,
    handleRemoveParticipant,
  } = useMeetingEditorParticipants();

  const isProjectListLoading = Boolean(isProjectsLoading) && projectOptions.length === 0;
  const hasPendingProjectDependencies =
    Boolean(selectedProjectId) &&
    (isProjectsLoading || isProjectUsersLoading || isCompanyUsersLoading || !selectedProject);
  const isParticipantsLoading =
    (!ignoreBusyParticipantsLoading && isBusy) || hasPendingProjectDependencies;

  const {
    open: isCreateProjectDialogOpen,
    onOpenChange: handleCreateProjectDialogOpenChange,
    onSuccess: handleCreateProjectSuccess,
  } = createProjectDialogProps;

  if (isLoading || isProjectListLoading) {
    return <MeetingFormPageSkeleton />;
  }

  return (
    <>
      <MeetingFormPage title={title} onBack={onBack} headerActions={headerActions}>
        <MeetingFormPageBody>
          <MeetingBasicInfo
            control={form.control}
            register={form.register}
            errors={errors}
            projects={projectOptions}
            isProjectsLoading={isProjectsLoading}
            onProjectSelect={handleProjectSelect}
            onCreateProject={openCreateProjectDialog}
          />
          <ParticipantsManager
            title={t('form.participants_title')}
            withBorder
            participants={participants}
            isLoading={isParticipantsLoading}
            toolbar={{
              kind: 'visible',
              currentUserId,
              searchPlaceholder: t('form.participants_search_placeholder'),
              onSearch: handleSearchParticipants,
              onAddParticipant: handleAddParticipant,
            }}
            removal={{
              kind: 'disabled',
            }}
          />
          <MeetingFormActions
            onCancel={onCancel}
            onPrimaryAction={onPrimaryAction}
            primaryActionDisabled={!isValid || isBusy || primaryActionDisabled}
            primaryActionText={primaryActionText}
          />
          <MeetingFormSubmitError message={submitErrorMessage} />
        </MeetingFormPageBody>
      </MeetingFormPage>
      <CreateProjectDialog
        open={isCreateProjectDialogOpen}
        onOpenChange={handleCreateProjectDialogOpenChange}
        onSuccess={handleCreateProjectSuccess}
      />
    </>
  );
};
