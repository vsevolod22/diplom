import { useCurrentUser } from '@/features/auth';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCreateProject } from '../../model/api/use-create-project';
import { resolveCreateProjectStepTitleKey } from '../../model/utils/create-project-submit';
import { CreateProjectDialogContent } from './CreateProjectDialogContent';
import { CreateProjectDialogSteps } from './CreateProjectDialogSteps';
import { useCreateProjectDialogLifecycle } from './hooks/use-create-project-dialog-lifecycle';
import { useCreateProjectParticipants } from './hooks/use-create-project-participants';
import { useCreateProjectSteps } from './hooks/use-create-project-steps';
import { useCreateProjectSubmit } from './hooks/use-create-project-submit';
import type { CreateProjectDialogSubmitPayload } from './types/create-project-dialog.types';
import type { ProjectDTO } from '@/shared/api/kubb/types';

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit?: (data: CreateProjectDialogSubmitPayload) => void;
  onSuccess?: (project: { id: string; title: string }) => void;
  onProjectCreated?: (project: ProjectDTO) => void;
  modal?: boolean;
}

export const CreateProjectDialog = ({
  open,
  onOpenChange,
  onSubmit,
  onSuccess,
  onProjectCreated,
  modal = true,
}: CreateProjectDialogProps) => {
  const { t } = useTranslation(['project', 'participants']);
  const { user: authUser } = useCurrentUser();
  const userId = authUser?.id ?? null;
  const currentCompanyId = authUser?.company_id ?? null;

  const {
    createProject,
    isPending: isCreatingProject,
    data: createdProject,
    reset: resetCreateProject,
  } = useCreateProject();
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);

  const {
    currentStep,
    projectInfo,
    handleInfoNext,
    handleMembersBack,
    handleMembersNext,
    handleIntegrationsBack,
    resetStepState,
  } = useCreateProjectSteps();

  const fallbackName = t('participants:fallback_name');
  const {
    participants,
    columnsConfig,
    isLoadingUsers,
    handleSearchParticipants,
    handleAddParticipant,
    handleRemoveParticipant,
    resetParticipants,
  } = useCreateProjectParticipants({
    companyId: currentCompanyId,
    fallbackName,
    t,
  });

  const resetDialogState = useCallback(() => {
    resetStepState();
    resetParticipants();
    setCreatedProjectId(null);
    resetCreateProject();
  }, [resetCreateProject, resetParticipants, resetStepState]);

  const isParticipantsLoading = isCreatingProject || isLoadingUsers;

  const startProjectCreation = useCreateProjectSubmit({
    currentUserId: userId,
    currentUserCompanyId: currentCompanyId,
    projectInfo,
    participants,
    fallbackName,
    isCreatingProject,
    createdProjectId,
    onSubmit,
    createProject,
  });

  const { isMdAndBelow, handleDrawerOpenChange, handleFinishFlow } = useCreateProjectDialogLifecycle({
    modal,
    open,
    createdProject,
    createdProjectId,
    onOpenChange,
    onSuccess,
    onProjectCreated,
    resetDialogState,
    setCreatedProjectId,
    startProjectCreation,
  });

  const dialogTitle = t(
    resolveCreateProjectStepTitleKey({ currentStep, isCreatingProject }),
  );

  return (
    <CreateProjectDialogContent
      open={open}
      modal={modal}
      isMdAndBelow={isMdAndBelow}
      dialogTitle={dialogTitle}
      onOpenChange={onOpenChange}
      onDrawerOpenChange={handleDrawerOpenChange}
      onDialogClose={resetDialogState}
    >
      <CreateProjectDialogSteps
        currentStep={currentStep}
        isCreatingProject={isCreatingProject}
        isDialog={isMdAndBelow}
        infoStep={{
          projectInfo,
          onNext: handleInfoNext,
        }}
        membersStep={{
          participants,
          currentUserId: userId,
          columnsConfig,
          isLoading: isParticipantsLoading,
          onSearch: handleSearchParticipants,
          onAdd: handleAddParticipant,
          onRemove: handleRemoveParticipant,
          onBack: handleMembersBack,
          onNext: handleMembersNext,
        }}
        integrationsStep={{
          createdProjectId,
          onBack: handleIntegrationsBack,
          onFinish: handleFinishFlow,
        }}
      />
    </CreateProjectDialogContent>
  );
};
