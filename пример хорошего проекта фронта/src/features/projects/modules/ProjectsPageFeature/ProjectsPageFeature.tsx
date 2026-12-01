import { useIsMobile } from '@/shared/hooks';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreateProjectDialog } from '../CreateProject/CreateProjectDialog';
import { ProjectSettingsDialog } from '../Settings/ProjectSettingsDialog';
import { ProjectsSection } from './ProjectsSection';

/**
 * Feature-level композиция страницы проектов с диалогами и основной витриной.
 */
export const ProjectsPageFeature = () => {
  const navigate = useNavigate();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [settingsProjectId, setSettingsProjectId] = useState<string | null>(null);
  const [settingsProjectName, setSettingsProjectName] = useState<string | undefined>(undefined);
  const closeSettingsDialog = () => {
    setSettingsProjectId(null);
    setSettingsProjectName(undefined);
  };
  const openCreateDialog = () => setIsCreateDialogOpen(true);
  const closeCreateDialog = () => setIsCreateDialogOpen(false);
  const openProjectSettings = (projectId: string, projectName: string) => {
    setSettingsProjectId(projectId);
    setSettingsProjectName(projectName);
  };
  const openProjectDetails = (projectId: string) => navigate(`/projects/${projectId}`);

  const isMobile = useIsMobile();
  const isSettingsOpen = Boolean(settingsProjectId);
  const shouldHideContent = isMobile && (isCreateDialogOpen || isSettingsOpen);

  return (
    <>
      <CreateProjectDialog
        modal={false}
        open={isCreateDialogOpen}
        onOpenChange={(open) => {
          if (open) {
            openCreateDialog();
            return;
          }
          closeCreateDialog();
        }}
      />
      {settingsProjectId ? (
        <ProjectSettingsDialog
          open={isSettingsOpen}
          projectId={settingsProjectId}
          projectName={settingsProjectName}
          onOpenChange={(open) => {
            if (!open) {
              closeSettingsDialog();
            }
          }}
          onDeleteSuccess={closeSettingsDialog}
        />
      ) : null}
      <div style={shouldHideContent ? { display: 'none' } : undefined}>
        <ProjectsSection
          onAddProject={openCreateDialog}
          onProjectClick={openProjectDetails}
          onEditProject={openProjectSettings}
        />
      </div>
    </>
  );
};
