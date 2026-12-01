import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-134 meetings forms/dialogs integration contracts', () => {
  it('keeps create/upload route shell wiring and modal orchestration stable', () => {
    const createPage = readSource('src/pages/dashboard/meeting/create/CreateMeetingsPage.tsx');
    const createModel = readSource(
      'src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts',
    );
    const createDialogs = readSource('src/pages/dashboard/meeting/create/model/hooks/use-meeting-dialogs.ts');
    const uploadPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');
    const uploadModel = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    );

    expect(createPage.source).toContain(
      "import { MeetingFormShell, MeetingFormShellSkeleton, EditReviewDialog } from '@/features/meetings';",
    );
    expect(createPage.source).toContain('<MeetingFormShell');
    expect(createPage.source).toContain('meetingBasicInfoProps={meetingBasicInfoProps}');
    expect(createPage.source).toContain('participantsManagerProps={participantsManagerProps}');
    expect(createPage.source).toContain('meetingFormActionsProps={meetingFormActionsProps}');
    expect(createPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(createPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(createPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');

    expect(createModel.source).toContain("import { useMeetingFormEntities } from '@/features/meetings';");
    expect(createModel.source).toContain("import { useMeetingDialogs } from './use-meeting-dialogs';");
    expect(createModel.source).toContain(
      'const { openEditDialog, editReviewDialogProps } = useMeetingDialogs({',
    );
    expect(createModel.source).toContain(
      'const participantsManagerProps = getParticipantsManagerProps(isSubmitting);',
    );
    expect(createModel.source).toContain('onPrimaryAction: openEditDialog,');
    expect(createModel.source).toContain('onContinueTooEarly: handleContinueWithoutSummary,');

    expect(createDialogs.source).toContain(
      'const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);',
    );
    expect(createDialogs.source).toContain('const openEditDialog = useCallback(() => {');
    expect(createDialogs.source).toContain('setIsEditDialogOpen(true);');
    expect(createDialogs.source).toContain(
      'void handleSubmit(async (formData: CreateMeetingFormValues) => {',
    );
    expect(createDialogs.source).toContain('await submitMeeting(formData);');
    expect(createDialogs.source).toContain('setIsEditDialogOpen(false);');

    expect(uploadPage.source).toContain(
      "import { MeetingFormShell, MeetingFormShellSkeleton, EditReviewDialog } from '@/features/meetings';",
    );
    expect(uploadPage.source).toContain('<MeetingFormShell');
    expect(uploadPage.source).toContain('headerActions={');
    expect(uploadPage.source).toContain('<UploadMeetingDialog {...uploadDialogProps} />');
    expect(uploadPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(uploadPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(uploadPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');
    expect(uploadPage.source).toContain('footerSlot={<ProcessingDialog open={isProcessing} />}');

    expect(uploadModel.source).toContain(
      'const { openUploadDialog, uploadButtonLabel, uploadDialogProps, meetingUploadFile, setMeetingUploadFile } =',
    );
    expect(uploadModel.source).toContain(
      'const participantsManagerProps = getParticipantsManagerProps(isSubmitting, {',
    );
    expect(uploadModel.source).toContain('ignoreBusyLoading: true,');
    expect(uploadModel.source).toContain('onPrimaryAction: handleUploadMeeting,');
    expect(uploadModel.source).toContain('const handleContinueTooEarly = useCallback(() => {');
    expect(uploadModel.source).toContain('onContinueTooEarly: handleContinueTooEarly,');
    expect(uploadModel.source).toContain('setIsUnsavedDialogOpen(true);');
    expect(uploadModel.source).toContain('await deleteMeetingAsync(editingMeetingId);');
  });

  it('keeps meeting form entities and shell integration contracts stable', () => {
    const meetingFormEntities = readSource(
      'src/features/meetings/form/model/hooks/use-meeting-form-entities.ts',
    );
    const meetingFormEntitiesState = readSource(
      'src/features/meetings/form/model/modules/meeting-form-entities-state.ts',
    );
    const meetingFormShell = readSource(
      'src/features/meetings/form/ui/MeetingFormShell/MeetingFormShell.tsx',
    );
    const meetingBasicInfo = readSource('src/features/meetings/form/ui/MeetingForm/MeetingBasicInfo.tsx');
    const meetingFormActions = readSource('src/features/meetings/form/ui/MeetingForm/MeetingFormActions.tsx');

    expect(meetingFormEntities.source).toContain(
      "from '../adapters/meeting-form-dialog-dependencies.adapter';",
    );
    expect(meetingFormEntities.source).toContain("from '../modules/meeting-form-entities-state';");
    expect(meetingFormEntities.source).toContain(
      'const projectOptions = useMemo(() => toMeetingFormProjectOptions(projects), [projects]);',
    );
    expect(meetingFormEntities.source).toContain('resolveSelectedMeetingProjectId(watchedProjectId)');
    expect(meetingFormEntities.source).toContain('resolveMeetingParticipantsLoading({');
    expect(meetingFormEntities.source).toContain('const participantsManager = useParticipantsManager({');
    expect(meetingFormEntities.source).toContain('skipNavigate: true,');
    expect(meetingFormEntities.source).toContain('onSuccess: (project: { id: string; title: string }) => {');
    expect(meetingFormEntities.source).toContain("setValue('projectId', project.id);");
    expect(meetingFormEntities.source).toContain("setValue('projectTitle', project.title);");

    expect(meetingFormEntitiesState.source).toContain('export const toMeetingFormProjectOptions =');
    expect(meetingFormEntitiesState.source).toContain('export const resolveSelectedMeetingProjectId =');
    expect(meetingFormEntitiesState.source).toContain('export const resolveMeetingParticipantsLoading =');

    expect(meetingFormShell.source).toContain(
      "import { MeetingBasicInfo } from '../MeetingForm/MeetingBasicInfo';",
    );
    expect(meetingFormShell.source).toContain(
      "import { MeetingFormActions } from '../MeetingForm/MeetingFormActions';",
    );
    expect(meetingFormShell.source).toContain(
      "import { ParticipantsManager } from '@/features/participants';",
    );
    expect(meetingFormShell.source).toContain('export interface MeetingFormShellProps');
    expect(meetingFormShell.source).toContain(
      '<DashboardPageHeader title={title} onBack={onBack} actions={headerActions} />',
    );
    expect(meetingFormShell.source).toContain('<MeetingBasicInfo {...meetingBasicInfoProps} />');
    expect(meetingFormShell.source).toContain(
      "<ParticipantsManager {...participantsManagerProps} withBorder title={t('form.participants_title')} />",
    );
    expect(meetingFormShell.source).toContain('<MeetingFormActions {...meetingFormActionsProps} />');
    expect(meetingFormShell.source).toContain(
      'submitErrorMessage ? t(submitErrorMessage, { defaultValue: submitErrorMessage }) : undefined',
    );
    expect(meetingFormShell.source).toContain('participantsManagerProps: ParticipantsManagerProps;');
    expect(meetingFormShell.source).toContain(
      'meetingFormActionsProps: ComponentProps<typeof MeetingFormActions>;',
    );

    expect(meetingBasicInfo.source).toContain('showProjectField = true,');
    expect(meetingBasicInfo.source).toContain('name="projectId"');
    expect(meetingBasicInfo.source).toContain(
      'onProjectSelect?.(projects.find((project) => project.id === value));',
    );
    expect(meetingBasicInfo.source).toContain('onCreateProject();');

    expect(meetingFormActions.source).toContain("primaryActionText ?? t('global:common.next')");
    expect(meetingFormActions.source).toContain("cancelText ?? t('global:common.cancel')");
    expect(meetingFormActions.source).toContain(
      '<Button onClick={onPrimaryAction} disabled={isPrimaryDisabled} aria-disabled={isPrimaryDisabled}>',
    );
  });

  it('keeps participants/settings dialogs wiring stable on meeting details route', () => {
    const participantsDialog = readSource(
      'src/features/meetings/members/modules/MeetingParticipantsDialog/MeetingParticipantsDialog.tsx',
    );
    const settingsDialog = readSource(
      'src/features/meetings/form/modules/MeetingDialogs/MeetingSettingsDialog.tsx',
    );
    const mobileMeetingActions = readSource('src/pages/dashboard/meeting/view/ui/MobileMeetingActions.tsx');
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const meetingMainContent = readSource('src/pages/dashboard/meeting/view/modules/MeetingMainContent.tsx');

    expect(participantsDialog.source).toContain(
      "import { useMeetingParticipantsAdapter } from '../../model/hooks/use-meeting-participants-adapter';",
    );
    expect(participantsDialog.source).toContain('const {');
    expect(participantsDialog.source).toContain('searchParticipants,');
    expect(participantsDialog.source).toContain('addParticipant,');
    expect(participantsDialog.source).toContain('removeParticipant,');
    expect(participantsDialog.source).toContain('if (isMobile) {');
    expect(participantsDialog.source).toContain('<Drawer');
    expect(participantsDialog.source).toContain('<Dialog');
    expect(participantsDialog.source).toContain('onOpenChange?.(next);');

    expect(settingsDialog.source).toContain(
      "import { MeetingBasicInfo } from '../../ui/MeetingForm/MeetingBasicInfo';",
    );
    expect(settingsDialog.source).toContain(
      "import { MeetingFormActions } from '../../ui/MeetingForm/MeetingFormActions';",
    );
    expect(settingsDialog.source).toContain(
      "import { useMeetingSettingsDialogModel } from '../../model/hooks/use-meeting-settings-dialog-model';",
    );
    expect(settingsDialog.source).toContain('const {');
    expect(settingsDialog.source).toContain('meetingBasicInfoProps,');
    expect(settingsDialog.source).toContain('meetingFormActionsProps,');
    expect(settingsDialog.source).toContain('<MeetingBasicInfo');
    expect(settingsDialog.source).toContain('<MeetingFormActions');
    expect(settingsDialog.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(settingsDialog.source).toContain('<UnsavedChangesDialog');
    expect(settingsDialog.source).toContain('void deleteMeetingAsync(meetingId)');

    expect(mobileMeetingActions.source).toContain(
      "import { MeetingParticipantsDialog } from '@/features/meetings';",
    );
    expect(mobileMeetingActions.source).toContain('<MeetingParticipantsDialog');
    expect(mobileMeetingActions.source).toContain('defaultParticipantsOpen = false,');
    expect(mobileMeetingActions.source).toContain('onOpenSettings: () => void;');
    expect(mobileMeetingActions.source).toContain('<Button variant="secondary" onClick={onOpenSettings}>');

    expect(meetingPage.source).toContain("import { useMeetingUserRole } from '@/features/meetings';");
    expect(meetingMainContent.source).toContain(
      "import { MeetingSettingsDialog } from '@/features/meetings';",
    );
    expect(meetingMainContent.source).toContain(
      "import { MobileMeetingActions } from '../ui/MobileMeetingActions';",
    );
    expect(meetingPage.source).toContain('const [isSettingsOpen, setIsSettingsOpen] = useState(false);');
    expect(meetingPage.source).toContain('const handleOpenSettings = useCallback(() => {');
    expect(meetingPage.source).toContain('setIsSettingsOpen(true);');
    expect(meetingPage.source).toContain('if (locationState?.preferProjectsBackNavigation) {');
    expect(meetingMainContent.source).toContain('<MobileMeetingActions');
    expect(meetingMainContent.source).toContain('defaultParticipantsOpen={defaultParticipantsOpen}');
    expect(meetingMainContent.source).toContain('<MeetingSettingsDialog');
    expect(meetingMainContent.source).toContain('open={isSettingsOpen}');
    expect(meetingMainContent.source).toContain('onOpenChange={onSettingsOpenChange}');
    expect(meetingMainContent.source).toContain("import { Link } from 'react-router-dom';");
    expect(meetingMainContent.source).toContain('const projectLink = meeting.projectId ? (');
  });

  it('preserves TASK-132 and TASK-133 boundary/decomposition contracts in forms/dialogs modules', () => {
    const participantsAdapter = readSource(
      'src/features/meetings/members/model/hooks/use-meeting-participants-adapter.ts',
    );
    const participantsState = readSource(
      'src/features/meetings/members/model/modules/meeting-participants-state.ts',
    );
    const formEntities = readSource('src/features/meetings/form/model/hooks/use-meeting-form-entities.ts');
    const formEntitiesState = readSource(
      'src/features/meetings/form/model/modules/meeting-form-entities-state.ts',
    );

    expect(participantsAdapter.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(participantsAdapter.source).toContain("import { useListCompanyUsers } from '@/features/company';");
    expect(participantsAdapter.source).toContain("import { useProjectUsers } from '@/features/projects';");
    expect(participantsAdapter.source).toContain("from '../modules/meeting-participants-state';");
    expect(participantsAdapter.source).toContain('createMeetingParticipantsPredicate');
    expect(participantsAdapter.source).toContain('createMeetingQueriesPredicate');
    expect(participantsAdapter.source).toContain('buildMeetingParticipantSearchSuggestions');
    expect(participantsAdapter.source).toContain('resolveCanManageMeetingParticipants');
    expect(participantsAdapter.source).not.toContain(
      "from '@/features/auth/model/api/users/use-current-user';",
    );
    expect(participantsAdapter.source).not.toContain(
      "from '@/features/projects/model/api/use-project-users';",
    );

    expect(formEntities.source).toContain("from '../adapters/meeting-form-dialog-dependencies.adapter';");
    expect(formEntities.source).toContain("from '../modules/meeting-form-entities-state';");
    expect(formEntities.source).toContain('toMeetingFormProjectOptions');
    expect(formEntities.source).toContain('resolveSelectedMeetingProjectId');
    expect(formEntities.source).toContain('resolveMeetingParticipantsLoading');
    expect(formEntities.source).not.toContain("from '@/features/projects/model/api/use-list-projects';");
    expect(formEntities.source).not.toContain("from '@/features/projects/model/api/use-project-users';");
    expect(formEntities.source).not.toContain("from '@/features/projects/model/types';");

    expect(participantsState.source).toContain('export const createMeetingParticipantsPredicate =');
    expect(participantsState.source).toContain('export const createMeetingQueriesPredicate =');
    expect(participantsState.source).toContain('export const resolveCanManageMeetingParticipants =');
    expect(participantsState.source).toContain('export const buildMeetingParticipantSearchSuggestions =');

    expect(formEntitiesState.source).toContain('export const toMeetingFormProjectOptions =');
    expect(formEntitiesState.source).toContain('export const resolveSelectedMeetingProjectId =');
    expect(formEntitiesState.source).toContain('export const resolveMeetingParticipantsLoading =');
  });
});
