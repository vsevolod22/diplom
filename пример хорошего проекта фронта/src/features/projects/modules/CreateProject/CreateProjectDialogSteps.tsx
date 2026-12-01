import type {
  Participant,
  ParticipantSuggestion,
  ParticipantsColumnsConfig,
} from '@/features/participants';
import type { ProjectInfoFormValues } from '../../model/form/project-info-form.control';
import type { CreateProjectStep } from './types/create-project-dialog.types';
import { CreateProjectInfoStep } from './CreateProjectInfoStep';
import { CreateProjectMembersStep } from './CreateProjectMembersStep';
import { CreateProjectIntegrationsStep } from './CreateProjectIntegrationsStep';

interface InfoStepProps {
  projectInfo: ProjectInfoFormValues | null;
  onNext: (data: ProjectInfoFormValues) => void;
}

interface MembersStepProps {
  participants: Participant[];
  currentUserId: string | null;
  columnsConfig: ParticipantsColumnsConfig;
  isLoading: boolean;
  onSearch: () => ParticipantSuggestion[];
  onAdd: (candidate: ParticipantSuggestion) => void;
  onRemove: (id: string) => void;
  onBack: () => void;
  onNext: () => void;
}

interface IntegrationsStepProps {
  createdProjectId: string | null;
  onBack: () => void;
  onFinish: () => void;
}

interface CreateProjectDialogStepsProps {
  currentStep: CreateProjectStep;
  isCreatingProject: boolean;
  isDialog: boolean;
  infoStep: InfoStepProps;
  membersStep: MembersStepProps;
  integrationsStep: IntegrationsStepProps;
}

export const CreateProjectDialogSteps = ({
  currentStep,
  isCreatingProject,
  isDialog,
  infoStep,
  membersStep,
  integrationsStep,
}: CreateProjectDialogStepsProps) => {
  switch (currentStep) {
    case 'info':
      return <CreateProjectInfoStep projectInfo={infoStep.projectInfo} onNext={infoStep.onNext} />;
    case 'members':
      return (
        <CreateProjectMembersStep
          isDialog={isDialog}
          isCreatingProject={isCreatingProject}
          isLoading={membersStep.isLoading}
          participants={membersStep.participants}
          currentUserId={membersStep.currentUserId}
          columnsConfig={membersStep.columnsConfig}
          onSearch={membersStep.onSearch}
          onAdd={membersStep.onAdd}
          onRemove={membersStep.onRemove}
          onBack={membersStep.onBack}
          onNext={membersStep.onNext}
        />
      );
    case 'integrations':
      return (
        <CreateProjectIntegrationsStep
          isDialog={isDialog}
          isCreatingProject={isCreatingProject}
          createdProjectId={integrationsStep.createdProjectId}
          onBack={integrationsStep.onBack}
          onFinish={integrationsStep.onFinish}
        />
      );
    default:
      return null;
  }
};
