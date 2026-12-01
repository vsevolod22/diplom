import {
  type Participant,
  type ParticipantSuggestion,
  type ParticipantsColumnsConfig,
  ParticipantsManager,
} from '@/features/participants';
import { InfoAlert, Loader } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import { ProjectFormContainer } from '../../ui/ProjectFormContainer';
import { ProjectFormFooter } from '../../ui/ProjectFormFooter';
import { ProjectInfoHeader } from '../../ui/ProjectInfoHeader';

interface CreateProjectMembersStepProps {
  isDialog: boolean;
  isCreatingProject: boolean;
  isLoading: boolean;
  participants: Participant[];
  currentUserId: string | null;
  columnsConfig: ParticipantsColumnsConfig;
  onSearch: () => ParticipantSuggestion[];
  onAdd: (candidate: ParticipantSuggestion) => void;
  onRemove: (id: string) => void;
  onBack: () => void;
  onNext: () => void;
}

export const CreateProjectMembersStep = ({
  isDialog,
  isCreatingProject,
  isLoading,
  participants,
  currentUserId,
  columnsConfig,
  onSearch,
  onAdd,
  onRemove,
  onBack,
  onNext,
}: CreateProjectMembersStepProps) => {
  const { t } = useTranslation(['project', 'participants']);

  if (isCreatingProject) {
    return (
      <div
        className={
          isDialog
            ? 'flex min-h-64 flex-1 flex-col items-center justify-center gap-4 text-center'
            : 'flex min-h-110 flex-col items-center justify-center gap-4 text-center'
        }
      >
        <span className="font-semibold text-lg text-text-quaternary md:text-[1.75rem]">
          {t('create.steps.project')}
        </span>
        <Loader classNameIcon="size-8 animate-spin text-primary md:size-12" />
      </div>
    );
  }

  return (
    <ProjectFormContainer isDialog>
      <div className="flex h-full flex-col gap-6">
        <ProjectInfoHeader title={t('form.create_title')} />
        <InfoAlert text={t('project:access.info')} />
        <ParticipantsManager
          className="self-stretch"
          participants={participants}
          columnsConfig={columnsConfig}
          isLoading={isLoading}
          title={t('project:access.add_title')}
          toolbar={{
            kind: 'visible',
            currentUserId,
            searchPlaceholder: t('participants:search_placeholder'),
            onSearch: onSearch,
            onAddParticipant: onAdd,
          }}
          removal={{
            kind: 'enabled',
            onRemoveParticipant: onRemove,
          }}
        />
      </div>
      <ProjectFormFooter
        isDialog
        onBack={onBack}
        onNext={onNext}
        nextLabel={t('actions.next', { ns: 'project' })}
        disabled={isLoading}
      />
    </ProjectFormContainer>
  );
};
