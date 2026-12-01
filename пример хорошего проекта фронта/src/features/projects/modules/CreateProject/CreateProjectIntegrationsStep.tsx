import { ProjectIntegrationsTab } from '@/features/integrations';
import { Loader } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import { ProjectFormContainer } from '../../ui/ProjectFormContainer';
import { ProjectFormFooter } from '../../ui/ProjectFormFooter';
import { ProjectInfoHeader } from '../../ui/ProjectInfoHeader';

interface CreateProjectIntegrationsStepProps {
  isDialog: boolean;
  isCreatingProject: boolean;
  createdProjectId: string | null;
  onBack: () => void;
  onFinish: () => void;
}

export const CreateProjectIntegrationsStep = ({
  isDialog,
  isCreatingProject,
  createdProjectId,
  onBack,
  onFinish,
}: CreateProjectIntegrationsStepProps) => {
  const { t } = useTranslation('project');

  return (
    <ProjectFormContainer isDialog>
      <ProjectInfoHeader title={t('integrations.title')} />
      {isCreatingProject ? (
        <div
          className={
            isDialog
              ? 'flex min-h-64 flex-1 items-center justify-center'
              : 'flex min-h-110 flex-col items-center justify-center'
          }
        >
          <Loader classNameIcon="size-8 animate-spin text-primary md:size-12" />
        </div>
      ) : (
        <ProjectIntegrationsTab projectId={createdProjectId ?? 'new-project'} />
      )}
      <ProjectFormFooter
        isDialog
        onBack={onBack}
        onNext={onFinish}
        nextLabel={isCreatingProject ? t('actions.creating') : t('actions.create')}
        disabled={isCreatingProject}
      />
    </ProjectFormContainer>
  );
};
