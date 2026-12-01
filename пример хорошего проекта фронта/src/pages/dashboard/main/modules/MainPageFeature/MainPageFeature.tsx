import { MeetingsCard, SaveRecordingModal, ScreenRecorder, StartRecordingModal } from '@/features/meetings';
import { CreateProjectDialog, ProjectSettingsDialog } from '@/features/projects';
import { useIsMobile } from '@/shared/hooks';
import { UnsavedChangesDialog } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import { useMainMeetings } from '../../model/use-main-meetings';
import { useMainPageDialogs } from '../../model/use-main-page-dialogs';
import { useMainProjects } from '../../model/use-main-projects';
import { MainPageQuickActions } from '../../ui/MainPageQuickActions';
import { DashboardProjectsSection } from '../../ui/DashboardProjectsSection';

export const MainPageFeature = () => {
  const { t } = useTranslation(['main', 'project', 'meetings']);

  const isMobile = useIsMobile();
  const projects = useMainProjects();
  const meetings = useMainMeetings();

  const dialogs = useMainPageDialogs({
    displayProjects: projects.displayProjects,
    isMobile,
    projectsLoading: projects.projectsLoading,
    recordingProjectOptions: projects.recordingProjectOptions,
    refetchProjects: projects.refetchProjects,
  });

  return (
    <>
      <StartRecordingModal
        {...dialogs.recording.startRecordingModalProps}
        onCreateProject={dialogs.openCreateProjectDialog}
      />
      <SaveRecordingModal {...dialogs.recording.saveRecordingModalProps} />
      {dialogs.recording.screenRecorder.shouldRender ? (
        <ScreenRecorder {...dialogs.recording.screenRecorder.props} />
      ) : null}
      <UnsavedChangesDialog {...dialogs.recording.errorDialogProps} />
      <CreateProjectDialog
        open={dialogs.isCreateProjectDialogOpen}
        onOpenChange={dialogs.handleCreateProjectDialogOpenChange}
        onSuccess={dialogs.handleCreateProjectSuccess}
      />
      {!dialogs.shouldHidePageContent ? (
        <div className="flex h-full flex-col gap-7 px-5 py-7 lg:gap-10 lg:px-11 lg:py-12">
          <div className="flex flex-col items-center gap-10">
            <MainPageQuickActions
              onStartRecording={dialogs.recording.openStartRecordingModal}
              onUploadMeeting={dialogs.handleUploadMeeting}
            />
            <DashboardProjectsSection
              isLoading={projects.projectsLoading}
              projects={projects.displayProjects}
              onProjectClick={dialogs.handleProjectClick}
              onEditProject={dialogs.openProjectSettings}
              onDeleteProject={projects.handleDeleteProject}
              onCreateProject={dialogs.openCreateProjectDialog}
              title={t('project:header.title')}
              emptyCta={t('project:header.add')}
            />
          </div>
          <MeetingsCard
            data={meetings.meetings}
            isLoading={meetings.isMeetingsLoading}
            isBackgroundFetching={meetings.isMeetingsBackgroundFetching}
            optionalColumns={['project']}
            cardTitle={t('main:last_meetings')}
            headerActionType="all"
            sortState={{ sortBy: meetings.sortBy, sortDir: meetings.sortDir }}
            onSortChange={meetings.handleSortChange}
          />
        </div>
      ) : null}
      {dialogs.settingsProjectId ? (
        <ProjectSettingsDialog
          open
          projectId={dialogs.settingsProjectId}
          projectName={dialogs.settingsProjectName}
          onOpenChange={dialogs.handleProjectSettingsOpenChange}
          onDeleteSuccess={dialogs.handleProjectSettingsDeleteSuccess}
        />
      ) : null}
    </>
  );
};
