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

describe('TASK-092 participants integration contracts on key pages', () => {
  it('create project dialog keeps participants manager and creator-in-members payload contracts', () => {
    const createProjectDialog = readSource('src/features/projects/modules/create-project/CreateProjectDialog.tsx');
    const createProjectDialogSteps = readSource('src/features/projects/modules/create-project/ProjectInfoForm.tsx');

    expect(createProjectDialog.source).toContain("from '@/features/participants';");
    expect(createProjectDialog.source).toContain('buildParticipantSuggestions');
    expect(createProjectDialog.source).toContain('const [participants, setParticipants] = useState<Participant[]>([]);');
    expect(createProjectDialog.source).toContain('buildParticipantSuggestions(users, fallbackName)');
    expect(createProjectDialog.source).toContain(
      'const allMemberIds = [currentUser.id, ...memberIds.filter((id) => id !== currentUser.id)];',
    );
    expect(createProjectDialog.source).toContain('members: allMemberIds,');
    expect(createProjectDialogSteps.source).toContain('<ParticipantsManager');
    expect(createProjectDialogSteps.source).toContain('currentUserId={currentUserId}');
    expect(createProjectDialogSteps.source).toContain('onSearch={onSearchParticipants}');
    expect(createProjectDialogSteps.source).toContain('onAddParticipant={onAddParticipant}');
    expect(createProjectDialogSteps.source).toContain('onRemoveParticipant={onRemoveParticipant}');
  });

  it('project access tab keeps participants manager role-gated management contracts', () => {
    const projectAccessTab = readSource('src/features/projects/modules/settings/ProjectAccessTab.tsx');

    expect(projectAccessTab.source).toContain("from '@/features/participants';");
    expect(projectAccessTab.source).toContain('buildParticipantSuggestions(apiUsers, fallbackName)');
    expect(projectAccessTab.source).toContain('addProjectUsers(projectId, [candidate.id]);');
    expect(projectAccessTab.source).toContain('setPendingDelete({ id, displayName });');
    expect(projectAccessTab.source).toContain('await toast.promise(deleteProjectUserAsync(projectId, pendingDelete.id), {');
    expect(projectAccessTab.source).toContain('const canManageParticipants = isCurrentUserCreator || hasElevatedProjectRole;');
    expect(projectAccessTab.source).toContain('resolveIsProjectParticipantRemovalDisabled({');
    expect(projectAccessTab.source).toContain('<ParticipantsManager');
    expect(projectAccessTab.source).toContain('showRemoveAction={canManageParticipants}');
    expect(projectAccessTab.source).toContain('hideToolbar={currentProjectRole === \'user\' && !isCurrentUserCreator}');
    expect(projectAccessTab.source).toContain('isRemoveDisabled={canManageParticipants ? isRemoveDisabled : undefined}');
  });

  it('meeting create/upload pages keep participants manager shell wiring contracts', () => {
    const createMeetingPage = readSource('src/pages/dashboard/meeting/create/CreateMeetingsPage.tsx');
    const uploadMeetingPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');
    const meetingFormShell = readSource('src/features/meetings/form/ui/MeetingFormShell/MeetingFormShell.tsx');

    expect(createMeetingPage.source).toContain('<MeetingFormShell');
    expect(createMeetingPage.source).toContain('participantsManagerProps={participantsManagerProps}');
    expect(uploadMeetingPage.source).toContain('<MeetingFormShell');
    expect(uploadMeetingPage.source).toContain('participantsManagerProps={participantsManagerProps}');

    expect(meetingFormShell.source).toContain("import { ParticipantsManager } from '@/features/participants';");
    expect(meetingFormShell.source).toContain(
      "<ParticipantsManager {...participantsManagerProps} withBorder title={t('form.participants_title')} />",
    );
    expect(meetingFormShell.source).toContain("import type { ParticipantsManagerProps } from '@/features/participants';");
    expect(meetingFormShell.source).toContain('participantsManagerProps: ParticipantsManagerProps;');
  });

  it('meeting form entities keep shared participants manager contract for page models', () => {
    const meetingFormEntities = readSource('src/features/meetings/form/model/hooks/use-meeting-form-entities.ts');
    const createPageModel = readSource(
      'src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts',
    );
    const uploadPageModel = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    );

    expect(meetingFormEntities.source).toContain("import { useParticipantsManager } from '@/features/participants';");
    expect(meetingFormEntities.source).toContain('const participantsManager = useParticipantsManager({');
    expect(meetingFormEntities.source).toContain('projectMembers,');
    expect(meetingFormEntities.source).toContain('externalSuggestions: includeParticipants ? suggestionPool : [],');
    expect(meetingFormEntities.source).toContain('onSearch: participantsManager.handleSearchParticipants,');
    expect(meetingFormEntities.source).toContain('currentUserId: user?.id ?? null,');
    expect(meetingFormEntities.source).toContain('const getParticipantsManagerProps = (');

    expect(createPageModel.source).toContain('const participantsManagerProps = getParticipantsManagerProps(isSubmitting);');
    expect(uploadPageModel.source).toContain('const participantsManagerProps = getParticipantsManagerProps(isSubmitting, {');
    expect(uploadPageModel.source).toContain('ignoreBusyLoading: true,');
  });

  it('meeting participants dialogs keep adapter, permission guard and invalidation contracts', () => {
    const participantsDialog = readSource(
      'src/features/meetings/members/modules/MeetingParticipantsDialog/MeetingParticipantsDialog.tsx',
    );
    const participantsAdapter = readSource('src/features/meetings/members/model/hooks/use-meeting-participants-adapter.ts');
    const meetingActionDialogs = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingActionDialogs.tsx');
    const mobileMeetingActions = readSource('src/pages/dashboard/meeting/view/ui/MobileMeetingActions.tsx');

    expect(participantsDialog.source).toContain(
      'const {\n    participants,\n    currentUserId,\n    isLoading,\n    isAdding,\n    isDeleting,\n    canManageParticipants,\n    searchParticipants,\n    addParticipant,\n    removeParticipant,\n    isRemoveDisabled,\n  } = useMeetingParticipantsAdapter(meetingId, projectId, companyId, true);',
    );
    expect(participantsDialog.source).toContain('if (!canManageParticipants) {');
    expect(participantsDialog.source).toContain("toast.info(t('meeting_dialogs.participants.forbidden_add'));");
    expect(participantsDialog.source).toContain('<ParticipantsManager');
    expect(participantsDialog.source).toContain('showRemoveAction={canManageParticipants}');

    expect(participantsAdapter.source).toContain(
      "import { useCurrentUser } from '@/features/auth';",
    );
    expect(participantsAdapter.source).toContain(
      "import { useListCompanyUsers } from '@/features/company';",
    );
    expect(participantsAdapter.source).toContain("import { useProjectUsers } from '@/features/projects';");
    expect(participantsAdapter.source).toContain("from './use-meeting-participants';");
    expect(participantsAdapter.source).toContain(
      'const addMutation = usePostApiV1MeetingUserMeetingIdAddUsers(kubbAuthHookClientOptions);',
    );
    expect(participantsAdapter.source).toContain(
      'const deleteMutation = useDeleteApiV1MeetingUserMeetingIdUserId(kubbAuthHookClientOptions);',
    );
    expect(participantsAdapter.source).toContain('const participantsPredicate = createMeetingParticipantsPredicate(meetingId);');
    expect(participantsAdapter.source).toContain('const meetingPredicate = createMeetingQueriesPredicate(meetingId);');
    expect(participantsAdapter.source).toContain('queryClient.invalidateQueries({ predicate: participantsPredicate })');
    expect(participantsAdapter.source).toContain('queryClient.invalidateQueries({ predicate: meetingPredicate })');
    expect(participantsAdapter.source).toContain('buildMeetingParticipantSearchSuggestions({');
    expect(participantsAdapter.source).toContain('mapCompanyUserToSuggestion,');
    expect(participantsAdapter.source).toContain(
      'if (projectUserIds.has(candidate.id) || hasMeetingParticipantWithId(participants, candidate.id)) {',
    );
    expect(participantsAdapter.source).toContain('meeting_id: meetingId,');
    expect(participantsAdapter.source).toContain('const buildAddMeetingParticipantsBody = (');
    expect(participantsAdapter.source).toContain('//! WARNING: Временный обход. Фактический обработчик add-users пока принимает');
    expect(participantsAdapter.source).toContain('data: buildAddMeetingParticipantsBody(candidate.id),');
    expect(participantsAdapter.source).toContain('user_id: userId,');
    expect(participantsAdapter.source).toContain('isMeetingParticipantRemovalDisabled(');

    expect(meetingActionDialogs.source).toContain('<MeetingParticipantsDialog');
    expect(meetingActionDialogs.source).toContain('meetingId={meeting.id}');
    expect(meetingActionDialogs.source).toContain('projectId={meeting.projectId}');
    expect(mobileMeetingActions.source).toContain('<MeetingParticipantsDialog');
    expect(mobileMeetingActions.source).toContain('meetingId={meeting.id}');
    expect(mobileMeetingActions.source).toContain('projectId={meeting.projectId}');
  });
});
