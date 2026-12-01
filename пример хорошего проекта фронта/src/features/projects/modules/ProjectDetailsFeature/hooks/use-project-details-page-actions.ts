import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { useNavigate } from 'react-router-dom';

import type { ProjectDetailsView, ProjectMeetingsSortBy, ProjectMeetingsSortDir } from '../../../model/types/project-details';

interface UseProjectDetailsPageActionsParams {
  sortBy: ProjectMeetingsSortBy;
  sortDir: ProjectMeetingsSortDir;
  setSortBy: (value: ProjectMeetingsSortBy) => void;
  setSortDir: (value: ProjectMeetingsSortDir) => void;
  openSettings: (tab: 'about' | 'access') => void;
  setCreateProjectDialogOpen: (open: boolean) => void;
  setRedirectingAfterDelete: (value: boolean) => void;
  setSelectedProjectForRecording: Dispatch<SetStateAction<string | null>>;
  openStartRecordingModal: () => void;
  project: ProjectDetailsView | null;
}

export const useProjectDetailsPageActions = ({
  sortBy,
  sortDir,
  setSortBy,
  setSortDir,
  openSettings,
  setCreateProjectDialogOpen,
  setRedirectingAfterDelete,
  setSelectedProjectForRecording,
  openStartRecordingModal,
  project,
}: UseProjectDetailsPageActionsParams) => {
  const navigate = useNavigate();

  const handleSortChange = useCallback(
    (nextSortBy: ProjectMeetingsSortBy) => {
      if (nextSortBy === sortBy) {
        setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
        return;
      }

      setSortBy(nextSortBy);
      setSortDir('desc');
    },
    [setSortBy, setSortDir, sortBy, sortDir],
  );

  const handleStartMeeting = useCallback(() => {
    if (!project) return;
    setSelectedProjectForRecording(project.id ?? null);
    openStartRecordingModal();
  }, [openStartRecordingModal, project, setSelectedProjectForRecording]);

  const handleUploadMeeting = useCallback(() => {
    if (!project) return;
    navigate('/meetings/upload', { state: { projectId: project.id, projectTitle: project.title } });
  }, [navigate, project]);

  const handleAccess = useCallback(() => {
    openSettings('access');
  }, [openSettings]);

  const handleSettings = useCallback(() => {
    openSettings('about');
  }, [openSettings]);

  const handleCreateProject = useCallback(() => {
    setCreateProjectDialogOpen(true);
  }, [setCreateProjectDialogOpen]);

  const handleDeleteSuccess = useCallback(() => {
    setRedirectingAfterDelete(true);
    navigate('/projects', { replace: true });
  }, [navigate, setRedirectingAfterDelete]);

  return {
    handleSortChange,
    handleStartMeeting,
    handleUploadMeeting,
    handleAccess,
    handleSettings,
    handleCreateProject,
    handleDeleteSuccess,
  };
};
