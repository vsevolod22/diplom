import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-137 meetings pages integration contracts', () => {
  it('keeps meetings list page query/recording/actions contracts stable', () => {
    const meetingsPage = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');

    expect(meetingsPage.source).toContain(
      "import { getMeetingItems, getMeetingsNextCursor, meetingQueryKeys, type Meeting, type MeetingsSortBy, type MeetingsSortDir } from '@/features/meetings';",
    );
    expect(meetingsPage.source).toContain("import { useListProjects } from '@/features/projects';");
    expect(meetingsPage.source).toContain('meetingQueryKeys,');
    expect(meetingsPage.source).toContain('getMeetingsNextCursor,');
    expect(meetingsPage.source).toContain('queryKey: meetingQueryKeys.list({');
    expect(meetingsPage.source).toContain("url: '/api/v1/meeting/'");
    expect(meetingsPage.source).toContain('getNextPageParam: (lastPage) => getMeetingsNextCursor(lastPage),');
    expect(meetingsPage.source).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(meetingsPage.source).toContain('<StartRecordingModal');
    expect(meetingsPage.source).toContain('<SaveRecordingModal');
    expect(meetingsPage.source).toContain(
      '{screenRecorder.shouldRender && <ScreenRecorder {...screenRecorder.props} />}',
    );
    expect(meetingsPage.source).toContain('<CreateProjectDialog');
    expect(meetingsPage.source).toContain('<UnsavedChangesDialog');
    expect(meetingsPage.source).toContain("navigate('/meetings/upload');");
    expect(meetingsPage.source).toContain('<MeetingsCard');
  });

  it('keeps create/upload routes integrated through shell/dialog/page-model contracts', () => {
    const createPage = readSource('src/pages/dashboard/meeting/create/CreateMeetingsPage.tsx');
    const createModel = readSource(
      'src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts',
    );
    const createPrefill = readSource('src/pages/dashboard/meeting/create/model/hooks/use-meeting-prefill.ts');
    const uploadPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');
    const uploadModel = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    );
    const uploadSubmit = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-upload-meeting-submit.ts',
    );
    const uploadPrefill = readSource('src/pages/dashboard/meeting/upload/model/hooks/use-meeting-prefill.ts');
    const prefillModule = readSource('src/pages/dashboard/meeting/model/modules/meeting-prefill.ts');

    expect(createPage.source).toContain('<MeetingFormShell');
    expect(createPage.source).toContain('meetingBasicInfoProps={meetingBasicInfoProps}');
    expect(createPage.source).toContain('participantsManagerProps={participantsManagerProps}');
    expect(createPage.source).toContain('meetingFormActionsProps={meetingFormActionsProps}');
    expect(createPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(createPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(createPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');

    expect(createModel.source).toContain("import { useMeetingFormEntities } from '@/features/meetings';");
    expect(createModel.source).toContain("import { useDraftMeetingGuard } from './use-draft-meeting-guard';");
    expect(createModel.source).toContain("import { useMeetingDialogs } from './use-meeting-dialogs';");
    expect(createModel.source).toContain("import { useMeetingPrefill } from './use-meeting-prefill';");
    expect(createModel.source).toContain(
      'const participantsManagerProps = getParticipantsManagerProps(isSubmitting);',
    );
    expect(createModel.source).toContain('onPrimaryAction: openEditDialog,');
    expect(createModel.source).toContain('onContinueTooEarly: handleContinueWithoutSummary,');
    expect(createModel.source).toContain('navigate(`/meetings/${meetingId}`, {');
    expect(createModel.source).toContain('replace: true,');
    expect(createModel.source).toContain('state: { preferProjectsBackNavigation: true },');

    expect(uploadPage.source).toContain('<MeetingFormShell');
    expect(uploadPage.source).toContain('<UploadMeetingDialog {...uploadDialogProps} />');
    expect(uploadPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(uploadPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(uploadPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');
    expect(uploadPage.source).toContain('footerSlot={<ProcessingDialog open={isProcessing} />}');

    expect(uploadModel.source).toContain("import { useMeetingFormEntities } from '@/features/meetings';");
    expect(uploadModel.source).toContain(
      'const participantsManagerProps = getParticipantsManagerProps(isSubmitting, {',
    );
    expect(uploadModel.source).toContain('ignoreBusyLoading: true,');
    expect(uploadModel.source).toContain('const handleUploadMeeting = useUploadMeetingSubmit({');
    expect(uploadModel.source).toContain('onPrimaryAction: handleUploadMeeting,');
    expect(uploadModel.source).toContain('onContinueTooEarly: handleContinueTooEarly,');
    expect(uploadModel.source).toContain('await deleteMeetingAsync(editingMeetingId);');
    expect(uploadModel.source).toContain("navigate('/meetings');");
    expect(uploadModel.source).toContain('navigate(`/meetings/${editingMeetingId}`, {');
    expect(uploadModel.source).toContain('state: { preferProjectsBackNavigation: true },');
    expect(uploadSubmit.source).toContain(
      "import { detectMediaAttributes } from '@/features/upload-meeting';",
    );
    expect(uploadSubmit.source).toContain(
      'const { mediaFormat, fileType } = detectMediaAttributes(meetingUploadFile);',
    );

    expect(createPrefill.source).toContain("export { useMeetingPrefill } from '@/features/meetings/form';");
    expect(uploadPrefill.source).toContain("from '@/pages/dashboard/meeting/model/modules/meeting-prefill';");
    expect(uploadPrefill.source).toContain('applyMeetingLocationPrefill');
    expect(uploadPrefill.source).toContain('applyMeetingEntityPrefill');
    expect(uploadPrefill.source).toContain('syncDraftMeetingIdRef');

    expect(prefillModule.source).toContain('export const applyMeetingLocationPrefill =');
    expect(prefillModule.source).toContain('export const applyMeetingEntityPrefill =');
    expect(prefillModule.source).toContain('export const syncDraftMeetingIdRef =');
    expect(prefillModule.source).toContain('export const toRoundedHalfHourTime =');
    expect(prefillModule.source).toContain('export const toClockTime =');
  });

  it('keeps meeting details route contracts stable for chat/edit-review/settings/mobile actions', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const meetingCommentsArea = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingCommentsArea.tsx',
    );
    const meetingReviewSection = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingReviewSection.tsx',
    );
    const meetingMainContent = readSource('src/pages/dashboard/meeting/view/modules/MeetingMainContent.tsx');
    const meetingDetails = readSource('src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts');
    const insightsTabs = readSource('src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx');
    const mobileActions = readSource('src/pages/dashboard/meeting/view/ui/MobileMeetingActions.tsx');
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);

    expect(meetingPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(meetingPage.source).toContain("import type { MeetingCommentQuote } from '@/features/meetings';");
    expect(meetingPage.source).toContain("import type { SelectionQuotePayload } from '@/features/meetings';");
    expect(meetingPage.source).toContain("import { useMeetingUserRole } from '@/features/meetings';");
    expect(meetingPage.source).toContain(
      "import { MeetingCommentsArea } from './modules/MeetingCommentsArea';",
    );
    expect(meetingPage.source).toContain(
      "import { MeetingMainContent } from './modules/MeetingMainContent';",
    );
    expect(meetingPage.source).toContain('const defaultShareOpen = Boolean(locationState?.openShare);');
    expect(meetingPage.source).toContain(
      'const defaultParticipantsOpen = Boolean(locationState?.openParticipants);',
    );
    expect(meetingPage.source).toContain('if (locationState?.preferProjectsBackNavigation) {');
    expect(meetingPage.source).toContain('navigate(projectRoute, { replace: true });');
    expect(meetingPage.source).toContain('<AskAiWidget');
    expect(meetingPage.source).toContain('<MeetingCommentsArea');

    expect(meetingCommentsArea.source).toContain(
      "import { type MeetingCommentQuote, useMeetingChat } from '@/features/meetings';",
    );
    expect(meetingCommentsArea.source).toContain("import { CommentsSidebar } from '@/features/meetings';");
    expect(meetingCommentsArea.source).toContain('const meetingChat = useMeetingChat({');
    expect(meetingCommentsArea.source).toContain('<CommentsSidebar');

    expect(meetingReviewSection.source).toContain(
      "import { type MeetingCommentQuote, type SelectionQuotePayload, useEditReviewController } from '@/features/meetings';",
    );
    expect(meetingReviewSection.source).toContain('const reviewController = useEditReviewController({');
    expect(meetingReviewSection.source).toContain('<MeetingInsightsTabs');
    expect(meetingReviewSection.source).toContain('controller={reviewController}');
    expect(meetingReviewSection.source).toContain('<MeetingSaveBar');

    expect(meetingMainContent.source).toContain(
      "import { MeetingSettingsDialog } from '@/features/meetings';",
    );
    expect(meetingMainContent.source).toContain(
      "import { MobileMeetingActions } from '../ui/MobileMeetingActions';",
    );
    expect(meetingMainContent.source).toContain("import { Link } from 'react-router-dom';");
    expect(meetingMainContent.source).toContain('const projectLink = meeting.projectId ? (');
    expect(meetingMainContent.source).toContain('<MeetingMetaItem icon={Folder} text={projectLink} />');
    expect(meetingMainContent.source).toContain('<MobileMeetingActions');
    expect(meetingMainContent.source).toContain('<MeetingSettingsDialog');
    expect(meetingMainContent.source).toContain('onOpenChange={onSettingsOpenChange}');

    expect(meetingDetails.source).toContain(
      "import { meetingDetailQueryOptions } from '@/features/meetings/core';",
    );
    expect(meetingDetails.source).toContain("import { parseApiError } from '@/shared/api/parse-api-error';");
    expect(meetingDetails.source).toContain("import { normalizeMeetingAccess } from '@/features/meetings';");
    expect(meetingDetails.source).toContain(
      'const query = useQuery(meetingDetailQueryOptions(meetingIdValue));',
    );
    expect(meetingDetails.source).toContain(
      "return mapMeetingDetails(query.data as ApiSchemas['MeetingDTO'], {",
    );
    expect(meetingDetails.source).toContain('formatErrorMessage(parseApiError(query.error).detail)');

    expect(insightsTabs.source).toContain("from '@/features/meetings';");
    expect(insightsTabs.source).toContain('EditReviewTabs,');
    expect(insightsTabs.source).toContain('type EditReviewController');
    expect(insightsTabs.source).toContain('const openExportDialog = useCallback(() => {');

    expect(mobileActions.source).toContain(
      "import { MeetingParticipantsDialog } from '@/features/meetings';",
    );
    expect(mobileActions.source).toContain("import { ShareMeetingDialog } from '@/features/share';");
    expect(mobileActions.source).toContain('defaultShareOpen = false,');
    expect(mobileActions.source).toContain('defaultParticipantsOpen = false,');
    expect(mobileActions.source).toContain('<MeetingParticipantsDialog');
    expect(mobileActions.source).toContain('<ShareMeetingDialog');
    expect(mobileActions.source).toContain('<Button variant="secondary" onClick={onOpenSettings}>');
  });

  it('preserves S1/S2 outcomes by avoiding meeting-model deep imports in page layer', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const insightsTabs = readSource('src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx');

    expect(meetingPage.source).not.toContain("from '@/features/meetings/model';");
    expect(insightsTabs.source).not.toContain("from '@/features/meetings/model';");
  });
});
