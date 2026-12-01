import { AskAiButton, AskAiWidget } from '@/features/ai-chat';
import { useCurrentUser } from '@/features/auth';
import { SaveRecordingModal, ScreenRecorder, StartRecordingModal } from '@/features/meetings';
import { LAST_OPENED_PROJECT_ID_STORAGE_KEY } from '@/shared/constants/storage';
import { useIsMobile, useRecordingFlow } from '@/shared/hooks';
import { UnsavedChangesDialog } from '@/shared/ui';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useListProjects } from '../../model/api/use-list-projects';
import { useProjectDetailsData } from '../../model/hooks/use-project-details-data';
import { useProjectMeetingActionsAccess } from '../../model/hooks/use-project-meeting-actions-access';
import { useProjectMeetingsInfiniteScroll } from '../../model/hooks/use-project-meetings-infinite-scroll';
import { useProjectRecordingOptions } from '../../model/hooks/use-project-recording-options';
import { CreateProjectDialog } from '../CreateProject/CreateProjectDialog';
import { ProjectSettingsDialog } from '../Settings/ProjectSettingsDialog';
import { ProjectDetailsPageContent } from './ProjectDetailsPageContent';
import { ProjectDetailsSkeleton } from './ProjectDetailsSkeleton';
import { useProjectDetailsFlow } from './hooks/use-project-details-flow';
import { useProjectDetailsPageActions } from './hooks/use-project-details-page-actions';
import { useProjectHighlightScopes } from './hooks/use-project-highlight-scopes';

export const ProjectDetailsFeature = () => {
  const navigate = useNavigate();
  const { projectId } = useParams();
  const { t } = useTranslation('project');
  const { user } = useCurrentUser();
  const {
    sortBy,
    sortDir,
    isSettingsOpen,
    settingsDefaultTab,
    isCreateProjectDialogOpen,
    isAskAiOpen,
    isRedirectingAfterDelete,
    activeHighlightScopes,
    setSortBy,
    setSortDir,
    openSettings,
    setSettingsOpen,
    setCreateProjectDialogOpen,
    setAskAiOpen,
    setRedirectingAfterDelete,
    setActiveHighlightScopes,
  } = useProjectDetailsFlow();

  const {
    projects: projectsList = [],
    isLoading: isProjectsLoading,
    refetch: refetchProjects,
  } = useListProjects({ status: 'active' });

  const {
    project,
    apiProject,
    isProjectLoading,
    isMeetingsLoading,
    isMeetingsError,
    meetingsErrorMessage,
    refetchMeetings,
    hasNextMeetingsPage,
    isFetchingNextMeetingsPage,
    fetchNextMeetingsPage,
  } = useProjectDetailsData(projectId, { sortBy, sortDir, limit: 10 });
  const isMobile = useIsMobile();
  const meetingsCount = project?.meetings.length ?? 0;
  const { meetingsScrollRef, setMeetingsEndRef } = useProjectMeetingsInfiniteScroll({
    isMobile,
    meetingsCount,
    hasNextMeetingsPage,
    isFetchingNextMeetingsPage,
    fetchNextMeetingsPage,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !projectId) {
      return;
    }

    localStorage.setItem(LAST_OPENED_PROJECT_ID_STORAGE_KEY, projectId);
  }, [projectId]);

  useProjectHighlightScopes({
    projectId,
    setActiveHighlightScopes,
  });

  const handleBack = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
      return;
    }

    navigate('/projects');
  }, [navigate]);

  const recordingProjectOptions = useProjectRecordingOptions(projectsList, project);
  const {
    startRecordingModalProps,
    saveRecordingModalProps,
    screenRecorder,
    openStartRecordingModal,
    setSelectedProjectForRecording,
    errorDialogProps,
  } = useRecordingFlow({ projectOptions: recordingProjectOptions, projectsLoading: isProjectsLoading });
  const shouldShowAddMeetingActions = useProjectMeetingActionsAccess(projectId, user?.id, apiProject);

  const {
    handleSortChange,
    handleStartMeeting,
    handleUploadMeeting,
    handleAccess,
    handleSettings,
    handleCreateProject,
    handleDeleteSuccess,
  } = useProjectDetailsPageActions({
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
  });

  if (isProjectLoading) {
    return <ProjectDetailsSkeleton />;
  }

  if (!project) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-4">
        <h2 className="font-semibold text-2xl text-text-tertiary">{t('details.not_found')}</h2>
        <button
          type="button"
          onClick={handleBack}
          className="flex h-9 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-primary px-3 py-1.5 transition-colors hover:bg-primary-hover"
        >
          <ArrowLeft className="h-4 w-4 text-on-primary" />
          <span className="font-medium text-on-primary text-sm">{t('details.back_to_projects')}</span>
        </button>
      </div>
    );
  }

  const shouldHidePageContent =
    isMobile &&
    (startRecordingModalProps.open ||
      saveRecordingModalProps.open ||
      isCreateProjectDialogOpen ||
      isSettingsOpen);

  if (isRedirectingAfterDelete) {
    return null;
  }

  return (
    <>
      <StartRecordingModal {...startRecordingModalProps} onCreateProject={handleCreateProject} />
      <SaveRecordingModal {...saveRecordingModalProps} />
      {screenRecorder.shouldRender ? <ScreenRecorder {...screenRecorder.props} /> : null}
      <UnsavedChangesDialog {...errorDialogProps} />
      {!shouldHidePageContent ? (
        <ProjectDetailsPageContent
          project={project}
          meetings={{
            scrollRef: meetingsScrollRef,
            isLoading: isMeetingsLoading,
            errorMessage: meetingsErrorMessage,
            showError: isMeetingsError,
            hasNextPage: hasNextMeetingsPage,
            showAddActions: shouldShowAddMeetingActions,
            sortBy,
            sortDir,
            onRetry: () => {
              void refetchMeetings();
            },
            onSortChange: handleSortChange,
            setEndRef: setMeetingsEndRef,
            onStartMeeting: handleStartMeeting,
            onUploadMeeting: handleUploadMeeting,
          }}
          highlight={{
            title: activeHighlightScopes.has('project-title'),
            description: activeHighlightScopes.has('project-description'),
          }}
          onBack={handleBack}
          onAccess={handleAccess}
          onSettings={handleSettings}
        />
      ) : null}
      <CreateProjectDialog
        open={isCreateProjectDialogOpen}
        onOpenChange={(open) => {
          setCreateProjectDialogOpen(open);
          if (!open) {
            void refetchProjects();
          }
        }}
        onSuccess={(createdProject) => {
          setCreateProjectDialogOpen(false);
          setSelectedProjectForRecording(createdProject.id);
          void refetchProjects();
        }}
      />
      {isSettingsOpen ? (
        <ProjectSettingsDialog
          open={isSettingsOpen}
          onOpenChange={setSettingsOpen}
          projectId={projectId ?? ''}
          projectName={project.title}
          project={apiProject}
          defaultTab={settingsDefaultTab}
          onDeleteSuccess={handleDeleteSuccess}
        />
      ) : null}
      {!isAskAiOpen ? <AskAiButton onClick={() => setAskAiOpen(true)} className="z-40" /> : null}
      <AskAiWidget
        open={isAskAiOpen}
        onClose={() => setAskAiOpen(false)}
        projectId={project.id}
        tenantId={user?.company_id ?? null}
      />
    </>
  );
};
