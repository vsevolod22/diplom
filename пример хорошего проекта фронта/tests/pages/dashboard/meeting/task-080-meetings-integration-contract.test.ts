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

describe('TASK-080 meetings integration contracts on key pages', () => {
  it('meetings list page keeps list query, recording and create-project integration contracts', () => {
    const meetingsPage = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');

    expect(meetingsPage.source).toContain(
      "import { getMeetingItems, getMeetingsNextCursor, meetingQueryKeys, type Meeting, type MeetingsSortBy, type MeetingsSortDir } from '@/features/meetings';",
    );
    expect(meetingsPage.source).toContain("import { useListProjects } from '@/features/projects';");
    expect(meetingsPage.source).toContain('meetingQueryKeys,');
    expect(meetingsPage.source).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(meetingsPage.source).toContain('queryKey: meetingQueryKeys.list({');
    expect(meetingsPage.source).toContain("url: '/api/v1/meeting/'");
    expect(meetingsPage.source).toContain('<StartRecordingModal');
    expect(meetingsPage.source).toContain('<SaveRecordingModal');
    expect(meetingsPage.source).toContain('<ScreenRecorder');
    expect(meetingsPage.source).toContain('<CreateProjectDialog');
    expect(meetingsPage.source).toContain('<UnsavedChangesDialog');
    expect(meetingsPage.source).toContain('onCreateProject={handleCreateProject}');
    expect(meetingsPage.source).toContain("navigate('/meetings/upload');");
    expect(meetingsPage.source).toContain('<MeetingsCard');
  });

  it('create meeting page composes shell and modals through page model contract', () => {
    const createPage = readSource('src/pages/dashboard/meeting/create/CreateMeetingsPage.tsx');
    const createModel = readSource(
      'src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts',
    );

    expect(createPage.source).toContain(
      "import { MeetingFormShell, MeetingFormShellSkeleton, EditReviewDialog } from '@/features/meetings';",
    );
    expect(createPage.source).toContain(
      "import { useCreateMeetingsPageModel } from './model/hooks/use-create-meetings-page-create-model';",
    );
    expect(createPage.source).toContain('<MeetingFormShell');
    expect(createPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(createPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(createPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');

    expect(createModel.source).toContain("import { useDraftMeetingGuard } from './use-draft-meeting-guard';");
    expect(createModel.source).toContain("import { useMeetingMutations } from './use-meeting-mutations';");
    expect(createModel.source).toContain("import { useMeetingPrefill } from './use-meeting-prefill';");
    expect(createModel.source).toContain("navigate('/meetings');");
    expect(createModel.source).toContain('navigate(`/meetings/${meetingId}`, {');
    expect(createModel.source).toContain('state: { preferProjectsBackNavigation: true },');
    expect(createModel.source).toContain('onPrimaryAction: openEditDialog,');
  });

  it('upload meeting page keeps upload/edit/unsaved integration contracts', () => {
    const uploadPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');
    const uploadModel = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    );
    const uploadSubmit = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-upload-meeting-submit.ts',
    );

    expect(uploadPage.source).toContain(
      "import { MeetingFormShell, MeetingFormShellSkeleton, EditReviewDialog } from '@/features/meetings';",
    );
    expect(uploadPage.source).toContain("import { UploadMeetingDialog } from '@/features/upload-meeting';");
    expect(uploadPage.source).toContain("import { ProcessingDialog } from './ui/ProcessingDialog';");
    expect(uploadPage.source).toContain('<UploadMeetingDialog {...uploadDialogProps} />');
    expect(uploadPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(uploadPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(uploadPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');
    expect(uploadPage.source).toContain('<ProcessingDialog open={isProcessing} />');

    expect(uploadModel.source).toContain("import { useDeleteMeeting } from '@/features/meetings';");
    expect(uploadModel.source).toContain("import { useUpdateMeeting } from '@/features/meetings';");
    expect(uploadModel.source).toContain('const handleUploadMeeting = useUploadMeetingSubmit({');
    expect(uploadSubmit.source).toContain(
      "import { detectMediaAttributes } from '@/features/upload-meeting';",
    );
    expect(uploadSubmit.source).toContain(
      'const { mediaFormat, fileType } = detectMediaAttributes(meetingUploadFile);',
    );
    expect(uploadModel.source).toContain('onContinueTooEarly: handleContinueTooEarly,');
    expect(uploadModel.source).toContain('await deleteMeetingAsync(editingMeetingId);');
    expect(uploadModel.source).toContain('navigate(`/meetings/${editingMeetingId}`, {');
    expect(uploadModel.source).toContain('state: { preferProjectsBackNavigation: true },');
    expect(uploadModel.source).toContain("navigate('/meetings');");
  });

  it('meeting details page keeps details/settings/chat/ask-ai integration contracts', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const meetingCommentsArea = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingCommentsArea.tsx',
    );
    const meetingReviewSection = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingReviewSection.tsx',
    );
    const meetingMainContent = readSource('src/pages/dashboard/meeting/view/modules/MeetingMainContent.tsx');

    expect(meetingPage.source).toContain("import { useMeetingUserRole } from '@/features/meetings';");
    expect(meetingPage.source).toContain(
      "import { useMeetingDetails } from './model/hooks/useMeetingDetails';",
    );
    expect(meetingPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(meetingPage.source).toContain("import type { MeetingCommentQuote } from '@/features/meetings';");
    expect(meetingCommentsArea.source).toContain("import { CommentsSidebar } from '@/features/meetings';");
    expect(meetingCommentsArea.source).toContain('const meetingChat = useMeetingChat({');
    expect(meetingReviewSection.source).toContain('const reviewController = useEditReviewController({');
    expect(meetingMainContent.source).toContain('<MeetingSettingsDialog');
    expect(meetingPage.source).toContain('<AskAiWidget');
    expect(meetingPage.source).toContain('<MeetingCommentsArea');
    expect(meetingPage.source).toContain("import { createGetQueryKey } from '@/shared/api/query-key-utils';");
    expect(meetingPage.source).toContain(
      "void queryClient.invalidateQueries({ queryKey: createGetQueryKey('/api/v1/meeting/') });",
    );
    expect(meetingPage.source).toContain("navigate('/meetings');");
    expect(meetingPage.source).toContain('if (locationState?.preferProjectsBackNavigation) {');
    expect(meetingMainContent.source).toContain("import { Link } from 'react-router-dom';");
  });

  it('meeting details model keeps typed query and error formatting contract', () => {
    const detailsHook = readSource('src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts');

    expect(detailsHook.source).toContain(
      "import { meetingDetailQueryOptions } from '@/features/meetings/core';",
    );
    expect(detailsHook.source).toContain("import { parseApiError } from '@/shared/api/parse-api-error';");
    expect(detailsHook.source).toContain('const { companyId } = normalizeMeetingAccess(payload);');
    expect(detailsHook.source).toContain('formatErrorMessage(parseApiError(query.error).detail)');
    expect(detailsHook.source).toContain(
      'const query = useQuery(meetingDetailQueryOptions(meetingIdValue));',
    );
    expect(detailsHook.source).toContain(
      "return mapMeetingDetails(query.data as ApiSchemas['MeetingDTO'], {",
    );
  });
});
