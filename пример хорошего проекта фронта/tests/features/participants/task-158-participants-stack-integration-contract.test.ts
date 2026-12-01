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

describe('TASK-158 participants stack integration contracts', () => {
  it('keeps create-project and project-settings entrypoints wired to participants manager contracts', () => {
    const createProjectDialog = readSource('src/features/projects/modules/create-project/CreateProjectDialog.tsx');
    const createProjectDialogSteps = readSource('src/features/projects/modules/create-project/ProjectInfoForm.tsx');
    const projectAccessTab = readSource('src/features/projects/modules/settings/ProjectAccessTab.tsx');

    expect(createProjectDialog.source).toContain("from '@/features/participants';");
    expect(createProjectDialog.source).toContain('buildParticipantSuggestions');
    expect(createProjectDialog.source).toContain(
      "from './model/types/create-project-dialog.types';",
    );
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
    expect(createProjectDialog.source).toContain("setCurrentStep('integrations');");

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

  it('keeps meeting create/upload form shells wired to shared participants manager flow', () => {
    const createMeetingPage = readSource('src/pages/dashboard/meeting/create/CreateMeetingsPage.tsx');
    const uploadMeetingPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');
    const meetingFormShell = readSource('src/features/meetings/form/ui/MeetingFormShell/MeetingFormShell.tsx');
    const meetingFormEntities = readSource('src/features/meetings/form/model/hooks/use-meeting-form-entities.ts');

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

    expect(meetingFormEntities.source).toContain("import { useParticipantsManager } from '@/features/participants';");
    expect(meetingFormEntities.source).toContain('const participantsManager = useParticipantsManager({');
    expect(meetingFormEntities.source).toContain('projectMembers,');
    expect(meetingFormEntities.source).toContain('externalSuggestions: includeParticipants ? suggestionPool : [],');
    expect(meetingFormEntities.source).toContain('externalSuggestionSources: includeParticipants ? suggestionSourcesById : new Map(),');
    expect(meetingFormEntities.source).toContain('const getParticipantsManagerProps = (');
    expect(meetingFormEntities.source).toContain('onSearch: participantsManager.handleSearchParticipants,');
  });

  it('keeps meeting participants dialog/list/details integration and adapter lifecycle contracts', () => {
    const participantsDialog = readSource(
      'src/features/meetings/members/modules/MeetingParticipantsDialog/MeetingParticipantsDialog.tsx',
    );
    const participantsAdapter = readSource('src/features/meetings/members/model/hooks/use-meeting-participants-adapter.ts');
    const meetingActionDialogs = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingActionDialogs.tsx');
    const mobileMeetingActions = readSource('src/pages/dashboard/meeting/view/ui/MobileMeetingActions.tsx');

    expect(participantsDialog.source).toContain('useMeetingParticipantsAdapter(meetingId, projectId, companyId, true);');
    expect(participantsDialog.source).toContain('showRemoveAction={canManageParticipants}');
    expect(participantsDialog.source).toContain("toast.info(t('meeting_dialogs.participants.forbidden_add'));");
    expect(participantsDialog.source).toContain('isRemoveDisabled={isRemoveDisabled}');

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
    expect(participantsAdapter.source).toContain('if (projectUserIds.has(candidate.id) || hasMeetingParticipantWithId(participants, candidate.id)) {');
    expect(participantsAdapter.source).toContain('meeting_id: meetingId,');
    expect(participantsAdapter.source).toContain('const buildAddMeetingParticipantsBody = (');
    expect(participantsAdapter.source).toContain('//! WARNING: Временный обход. Фактический обработчик add-users пока принимает');
    expect(participantsAdapter.source).toContain('data: buildAddMeetingParticipantsBody(candidate.id),');
    expect(participantsAdapter.source).toContain('user_id: userId,');
    expect(participantsAdapter.source).toContain('isMeetingParticipantRemovalDisabled(');

    expect(meetingActionDialogs.source).toContain('<MeetingParticipantsDialog');
    expect(meetingActionDialogs.source).toContain('meetingId={meeting.id}');
    expect(meetingActionDialogs.source).toContain('projectId={meeting.projectId}');
    expect(meetingActionDialogs.source).toContain('companyId={meeting.companyId}');

    expect(mobileMeetingActions.source).toContain('<MeetingParticipantsDialog');
    expect(mobileMeetingActions.source).toContain('meetingId={meeting.id}');
    expect(mobileMeetingActions.source).toContain('projectId={meeting.projectId}');
    expect(mobileMeetingActions.source).toContain('companyId={meeting.companyId}');
  });

  it('keeps TASK-156 boundaries and TASK-157 decomposition modules active in participants runtime paths', () => {
    const managerHook = readSource('src/features/participants/model/hooks/useParticipantsManager.ts');
    const toolbar = readSource('src/features/participants/modules/ParticipantsToolbar.tsx');
    const participantColumns = readSource('src/features/participants/modules/participantColumns.tsx');
    const sharedBoundary = readSource('src/features/participants/model/shared-boundary.ts');
    const participantsUtils = readSource('src/features/participants/model/utils/participants.ts');
    const managerState = readSource('src/features/participants/model/modules/participants-manager-state.ts');
    const participantsIndex = readSource('src/features/participants/index.ts');

    expect(sharedBoundary.source).toContain("import i18n from '@/shared/config/i18n/i18n';");
    expect(sharedBoundary.source).toContain("import type { ParticipantRole } from '@/shared/constants/roles';");
    expect(sharedBoundary.source).toContain("import { getUserRoleLabel } from '@/shared/utils/roles';");

    expect(participantsUtils.source).toContain("from '../shared-boundary';");
    expect(participantsUtils.source).not.toContain("from '@/shared/config/i18n/i18n'");
    expect(participantsUtils.source).not.toContain("from '@/shared/utils/roles'");

    expect(managerState.source).toContain("from '../shared-boundary';");
    expect(managerState.source).not.toContain("from '@/shared/utils/roles'");

    expect(managerHook.source).toContain("from '../modules/participants-manager-transitions';");
    expect(managerHook.source).toContain('resolveParticipantsProjectSync({');
    expect(managerHook.source).toContain('buildParticipantIdSet(participants)');
    expect(managerHook.source).toContain('addParticipantToList({');
    expect(managerHook.source).toContain('removeParticipantFromList({');

    expect(toolbar.source).toContain("from '../model/modules/participants-toolbar-state';");
    expect(toolbar.source).toContain('filterParticipantsToolbarSuggestions({');
    expect(toolbar.source).toContain('resolveParticipantsToolbarCandidate({');
    expect(toolbar.source).toContain('buildPreparedParticipantsToolbarSuggestions({');
    expect(toolbar.source).toContain('shouldShowParticipantsToolbarEmptyState({');

    expect(participantColumns.source).toContain("from '../model/modules/participants-display';");
    expect(participantColumns.source).toContain('buildParticipantDisplayMeta({');

    expect(participantsIndex.source).toContain("export { useParticipantsManager } from './model/hooks/useParticipantsManager';");
    expect(participantsIndex.source).toContain("export { ParticipantsManager, type ParticipantsManagerProps } from './ParticipantsManager';");
  });
});
