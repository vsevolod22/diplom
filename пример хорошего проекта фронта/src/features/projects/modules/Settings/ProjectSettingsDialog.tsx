import { useIsMobile } from '@/shared/hooks/useMobile/useMobile';
import { useDeleteProject } from '../../model/api/use-delete-project';
import { useGetProject } from '../../model/api/use-get-project';
import { useProjectSettingsAccess } from '../../model/hooks/use-project-settings-access';
import { ProjectQueryError } from '../../ui/ProjectQueryError';
import { ProjectSettingsDialogModalStack } from '../DeleteProject/DeleteResultDialog';
import { ProjectSettingsDialogContent } from './ProjectSettingsDialogContent';
import { useTranslation } from 'react-i18next';
import { useProjectSettingsDialogState } from './hooks/use-project-settings-dialog-state';
import { useProjectSettingsNavigation } from './hooks/use-project-settings-navigation';
import type { SettingsTab } from './types/settings.types';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import { ProjectSettingsDesktopShell } from './ui/ProjectSettingsDesktopShell';

interface ProjectSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectName?: string;
  project?: ProjectDTO;
  defaultTab?: SettingsTab;
  onDeleteSuccess?: () => void;
}
import { ProjectSettingsMobileShell } from './ui/ProjectSettingsMobileShell';

/**
 * Открывает настройки проекта с вкладками, правами доступа и модальным стеком удаления.
 * @returns JSX диалога или мобильного экрана настроек проекта.
 */
export const ProjectSettingsDialog = ({
  open,
  onOpenChange,
  projectId,
  projectName,
  project: projectProp,
  defaultTab = 'about',
  onDeleteSuccess,
}: ProjectSettingsDialogProps) => {
  const { t } = useTranslation(['project', 'global']);
  const isMobile = useIsMobile();
  const { deleteProjectAsync } = useDeleteProject();
  const shouldFetchProject = !projectProp;
  const {
    project: fetchedProject,
    isLoading: isProjectLoading,
    isError: isProjectError,
    errorMessage: projectErrorMessage,
    refetch: refetchProject,
  } = useGetProject(
    shouldFetchProject ? projectId : undefined,
  );
  const resolvedProject = projectProp ?? fetchedProject;

  const {
    activeTab,
    isDeleteDialogOpen,
    isDeletePending,
    setIsDeleteDialogOpen,
    isDeleteResultOpen,
    setIsDeleteResultOpen,
    deleteResultType,
    isAboutTabSaving,
    setIsAboutTabSaving,
    hasUnsavedChanges,
    setHasUnsavedChanges,
    isUnsavedDialogOpen,
    aboutTabRef,
    handleDeleteClick,
    handleConfirmDelete,
    handleDeleteResultAccept,
    handleDialogOpenChange,
    handleTabChange,
    handleSaveClick,
    handleUnsavedSave,
    handleUnsavedDiscard,
  } = useProjectSettingsDialogState({
    defaultTab,
    open,
    projectId,
    onOpenChange,
    deleteProject: deleteProjectAsync,
    onDeleteSuccess,
  });

  const navigationItems = useProjectSettingsNavigation({ t, onTabChange: handleTabChange });

  const { canDeleteProject, effectiveRole, hasElevatedSettingsAccess } = useProjectSettingsAccess({
    projectId,
    project: resolvedProject,
  });

  const shouldShowAboutSkeleton = activeTab === 'about' && isProjectLoading && shouldFetchProject && !resolvedProject;
  const shouldShowAboutError = activeTab === 'about' && shouldFetchProject && isProjectError && !resolvedProject;

  const content = shouldShowAboutError ? (
    <div className="flex flex-1 items-start px-4 py-8 md:px-8">
      <ProjectQueryError
        message={projectErrorMessage}
        onRetry={() => {
          void refetchProject();
        }}
        retryLabel={t('actions.retry', { defaultValue: 'Повторить' })}
        className="w-full max-w-xl"
      />
    </div>
  ) : (
    <ProjectSettingsDialogContent
      activeTab={activeTab}
      isMobile={isMobile}
      projectId={projectId}
      project={resolvedProject}
      showAboutSkeleton={shouldShowAboutSkeleton}
      navigationItems={navigationItems}
      canDeleteProject={canDeleteProject}
      onDeleteClick={handleDeleteClick}
      aboutTab={{
        ref: aboutTabRef,
        canEdit: hasElevatedSettingsAccess,
        hasUnsavedChanges,
        isSaving: isAboutTabSaving,
        onLoadingChange: setIsAboutTabSaving,
        onDirtyChange: setHasUnsavedChanges,
        onSave: handleSaveClick,
      }}
      hasElevatedSettingsAccess={hasElevatedSettingsAccess}
      effectiveRole={effectiveRole}
    />
  );

  const modalStack = (
    <ProjectSettingsDialogModalStack
      isDeleteDialogOpen={isDeleteDialogOpen}
      setIsDeleteDialogOpen={setIsDeleteDialogOpen}
      handleConfirmDelete={handleConfirmDelete}
      isDeletePending={isDeletePending}
      isDeleteResultOpen={isDeleteResultOpen}
      setIsDeleteResultOpen={setIsDeleteResultOpen}
      deleteResultType={deleteResultType}
      projectName={projectName}
      handleDeleteResultAccept={handleDeleteResultAccept}
      isUnsavedDialogOpen={isUnsavedDialogOpen}
      handleUnsavedSave={handleUnsavedSave}
      handleUnsavedDiscard={handleUnsavedDiscard}
      isAboutTabSaving={isAboutTabSaving}
    />
  );

  if (isMobile) {
    return (
      <ProjectSettingsMobileShell
        open={open}
        backLabel={t('global:common.back')}
        onBack={() => handleDialogOpenChange(false)}
        modalStack={modalStack}
      >
        {content}
      </ProjectSettingsMobileShell>
    );
  }

  return (
    <ProjectSettingsDesktopShell
      open={open}
      onOpenChange={handleDialogOpenChange}
      title={t('settings.title')}
      showSkeletonTitle={shouldShowAboutSkeleton}
      modalStack={modalStack}
    >
      {content}
    </ProjectSettingsDesktopShell>
  );
};
