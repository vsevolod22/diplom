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

describe('TASK-128 meetings edit-review integration contracts', () => {
  it('keeps meeting details page wiring for review controller, tabs, and quote navigation', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const meetingReviewSection = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingReviewSection.tsx',
    );
    const meetingInsightsTabs = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx',
    );
    const editReviewTabs = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/EditReviewTabs.tsx',
    );
    const reviewPublicApi = readSource('src/features/meetings/review/index.ts');

    expect(meetingReviewSection.source).toContain(
      "import { type MeetingCommentQuote, type SelectionQuotePayload, useEditReviewController } from '@/features/meetings';",
    );
    expect(meetingReviewSection.source).toContain('const reviewController = useEditReviewController({');
    expect(meetingReviewSection.source).toContain('meetingId: meeting.id,');
    expect(meetingReviewSection.source).toContain('projectId: meeting.projectId,');
    expect(meetingReviewSection.source).toContain('<MeetingInsightsTabs');
    expect(meetingReviewSection.source).toContain('controller={reviewController}');
    expect(meetingReviewSection.source).toContain('<MeetingSaveBar');
    expect(meetingReviewSection.source).toContain('visible={reviewController.isEditing}');
    expect(meetingPage.source).toContain(
      'const [pendingQuote, setPendingQuote] = useState<SelectionQuotePayload | null>(null);',
    );
    expect(meetingPage.source).toContain('pendingQuote={pendingQuote}');
    expect(meetingPage.source).toContain('onQuoteNavigate={handleQuoteNavigate}');

    expect(meetingInsightsTabs.source).toContain('<EditReviewTabs');
    expect(meetingInsightsTabs.source).toContain('onQuoteToChat={onQuoteToChat}');
    expect(meetingInsightsTabs.source).toContain('highlightedQuote={highlightedQuote}');
    expect(meetingInsightsTabs.source).toContain('quoteNavigationToken={quoteNavigationToken}');
    expect(meetingInsightsTabs.source).toContain('onClearHighlight={onClearHighlight}');

    expect(reviewPublicApi.source).toContain(
      "export { EditReviewDialog } from './modules/EditReviewDialog/EditReviewDialog';",
    );
    expect(reviewPublicApi.source).toContain(
      "export { EditReviewTabs } from './modules/EditReviewTabs/EditReviewTabs';",
    );
    expect(reviewPublicApi.source).toContain(
      "export { useEditReviewController } from './model/hooks/use-edit-review-controller';",
    );
    expect(reviewPublicApi.source).toContain(
      "export type { EditReviewController } from './model/hooks/use-edit-review-controller';",
    );

    expect(editReviewTabs.source).toContain('resolveEditReviewQuoteHighlightState(highlightedQuote);');
    expect(editReviewTabs.source).toContain('const navigationRequest = resolveQuoteNavigationRequest({');
    expect(editReviewTabs.source).toContain('if (currentTab !== navigationRequest.tab) {');
    expect(editReviewTabs.source).toContain(
      "element.scrollIntoView({ behavior: 'smooth', block: 'center' });",
    );
  });

  it('keeps create-page review dialog flow and dialog lifecycle contracts stable', () => {
    const createPage = readSource('src/pages/dashboard/meeting/create/CreateMeetingsPage.tsx');
    const createModel = readSource(
      'src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts',
    );
    const createDialogs = readSource('src/pages/dashboard/meeting/create/model/hooks/use-meeting-dialogs.ts');
    const editReviewDialog = readSource(
      'src/features/meetings/review/modules/EditReviewDialog/EditReviewDialog.tsx',
    );

    expect(createPage.source).toContain(
      "import { MeetingFormShell, MeetingFormShellSkeleton, EditReviewDialog } from '@/features/meetings';",
    );
    expect(createPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');

    expect(createModel.source).toContain("import { useMeetingDialogs } from './use-meeting-dialogs';");
    expect(createModel.source).toContain('onPrimaryAction: openEditDialog,');
    expect(createModel.source).toContain('onContinueTooEarly: handleContinueWithoutSummary,');

    expect(createDialogs.source).toContain('setIsEditDialogOpen(true);');
    expect(createDialogs.source).toContain(
      'void handleSubmit(async (formData: CreateMeetingFormValues) => {',
    );
    expect(createDialogs.source).toContain('await submitMeeting(formData);');
    expect(createDialogs.source).toContain('setIsEditDialogOpen(false);');

    expect(editReviewDialog.source).toContain('enabled: open,');
    expect(editReviewDialog.source).toContain('initialEditing: true,');
    expect(editReviewDialog.source).toContain('exitEditModeOnSave: false,');
    expect(editReviewDialog.source).toContain('controller.resetSummaryChanges();');
    expect(editReviewDialog.source).toContain('controller.resetTranscriptChanges();');
    expect(editReviewDialog.source).toContain('controller.resetTodoChanges();');
    expect(editReviewDialog.source).toContain('if (onContinueTooEarly) {');
    expect(editReviewDialog.source).toContain('onContinueTooEarly();');
  });

  it('keeps upload-page edit-review integration for continue-too-early and unsaved cleanup branches', () => {
    const uploadPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');
    const uploadModel = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    );

    expect(uploadPage.source).toContain(
      "import { MeetingFormShell, MeetingFormShellSkeleton, EditReviewDialog } from '@/features/meetings';",
    );
    expect(uploadPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(uploadPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');

    expect(uploadModel.source).toContain('setIsEditDialogOpen(true);');
    expect(uploadModel.source).toContain('const handleContinueTooEarly = useCallback(() => {');
    expect(uploadModel.source).toContain('await updateMeetingAsync(editingMeetingId, {');
    expect(uploadModel.source).toContain('onContinueTooEarly: handleContinueTooEarly,');
    expect(uploadModel.source).toContain('setIsUnsavedDialogOpen(true);');
    expect(uploadModel.source).toContain('await deleteMeetingAsync(editingMeetingId);');
    expect(uploadModel.source).toContain('navigate(`/meetings/${editingMeetingId}`, {');
    expect(uploadModel.source).toContain('state: { preferProjectsBackNavigation: true },');
  });

  it('preserves TASK-126 and TASK-127 boundary/decomposition contracts inside edit-review modules', () => {
    const editReviewData = readSource('src/features/meetings/review/model/hooks/use-edit-review-data.ts');
    const editReviewController = readSource(
      'src/features/meetings/review/model/hooks/use-edit-review-controller.ts',
    );
    const editReviewTabs = readSource(
      'src/features/meetings/review/modules/EditReviewTabs/EditReviewTabs.tsx',
    );

    expect(editReviewData.source).toContain("from '@/features/meetings/todo/model';");
    expect(editReviewData.source).toContain('useTodoProjectAssignees(projectId);');
    expect(editReviewData.source).not.toContain("from '@/features/projects';");
    expect(editReviewData.source).not.toContain("from '@/features/projects/model/api/use-project-users';");

    expect(editReviewController.source).toContain("from '../modules/edit-review-controller-state';");
    expect(editReviewController.source).toContain('normalizeEditReviewFormValues(values);');
    expect(editReviewController.source).toContain('return cachedSummary ?? dataState.summary ?? null;');
    expect(editReviewController.source).toContain(
      'const baselineState = buildTranscriptBaselineState(readInitialSummaryData());',
    );

    expect(editReviewTabs.source).toContain("from '../../model/modules/edit-review-tabs-state';");
    expect(editReviewTabs.source).toContain('computeEditReviewTabsState({');
    expect(editReviewTabs.source).toContain('resolveEditReviewQuoteHighlightState(highlightedQuote);');
    expect(editReviewTabs.source).toContain('const navigationRequest = resolveQuoteNavigationRequest({');
  });
});
