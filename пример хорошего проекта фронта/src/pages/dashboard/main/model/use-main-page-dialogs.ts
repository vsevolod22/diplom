import { useRecordingFlow } from '@/shared/hooks';
import type { Project } from '@/features/projects';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MainRecordingProjectOption } from './types/main-page.types';

interface UseMainPageDialogsOptions {
  displayProjects: Project[];
  isMobile: boolean;
  projectsLoading: boolean;
  recordingProjectOptions: MainRecordingProjectOption[];
  refetchProjects: () => void;
}

interface CreateProjectSuccessPayload {
  id: string;
}

export const useMainPageDialogs = ({
  displayProjects,
  isMobile,
  projectsLoading,
  recordingProjectOptions,
  refetchProjects,
}: UseMainPageDialogsOptions) => {
  const navigate = useNavigate();
  
  const recording = useRecordingFlow({
    projectOptions: recordingProjectOptions,
    projectsLoading,
  });

  const [isCreateProjectDialogOpen, setIsCreateProjectDialogOpen] = useState(false);
  const [settingsProjectId, setSettingsProjectId] = useState<string | null>(null);

  const openCreateProjectDialog = useCallback((): void => {
    setIsCreateProjectDialogOpen(true);
  }, []);

  const closeCreateProjectDialog = useCallback((): void => {
    setIsCreateProjectDialogOpen(false);
  }, []);

  const openProjectSettings = useCallback((projectId: string): void => {
    setSettingsProjectId(projectId);
  }, []);

  const closeProjectSettings = useCallback((): void => {
    setSettingsProjectId(null);
  }, []);

  const handleCreateProjectDialogOpenChange = useCallback(
    (open: boolean): void => {
      if (open) {
        openCreateProjectDialog();
        return;
      }

      closeCreateProjectDialog();
      refetchProjects();
    },
    [closeCreateProjectDialog, openCreateProjectDialog, refetchProjects],
  );

  const handleCreateProjectSuccess = useCallback(
    (project: CreateProjectSuccessPayload): void => {
      closeCreateProjectDialog();
      recording.setSelectedProjectForRecording(project.id);
      refetchProjects();
    },
    [closeCreateProjectDialog, recording, refetchProjects],
  );

  const handleProjectSettingsOpenChange = useCallback(
    (open: boolean): void => {
      if (open) {
        return;
      }

      closeProjectSettings();
      refetchProjects();
    },
    [closeProjectSettings, refetchProjects],
  );

  const handleProjectSettingsDeleteSuccess = useCallback((): void => {
    closeProjectSettings();
    refetchProjects();
  }, [closeProjectSettings, refetchProjects]);

  const handleProjectClick = useCallback(
    (projectId: string): void => {
      navigate(`/projects/${projectId}`);
    },
    [navigate],
  );

  const handleUploadMeeting = useCallback((): void => {
    navigate('/meetings/upload');
  }, [navigate]);

  const settingsProjectName = useMemo(
    (): string | undefined => displayProjects.find((project) => project.id === settingsProjectId)?.title,
    [displayProjects, settingsProjectId],
  );

  const shouldHidePageContent =
    isMobile &&
    (recording.startRecordingModalProps.open ||
      recording.saveRecordingModalProps.open ||
      isCreateProjectDialogOpen ||
      Boolean(settingsProjectId));

  return {
    recording,
    isCreateProjectDialogOpen,
    settingsProjectId,
    settingsProjectName,
    shouldHidePageContent,
    openCreateProjectDialog,
    handleCreateProjectDialogOpenChange,
    handleCreateProjectSuccess,
    openProjectSettings,
    handleProjectSettingsOpenChange,
    handleProjectSettingsDeleteSuccess,
    handleProjectClick,
    handleUploadMeeting,
  };
};
