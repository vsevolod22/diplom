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

describe('TASK-095 share integration contracts on key pages', () => {
  it('meetings card action dialogs keep share wiring contracts', () => {
    const meetingActionDialogs = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingActionDialogs.tsx');

    expect(meetingActionDialogs.source).toContain("import { ShareMeetingDialog } from '@/features/share';");
    expect(meetingActionDialogs.source).toContain('<ShareMeetingDialog');
    expect(meetingActionDialogs.source).toContain('meetingId={meeting.id}');
    expect(meetingActionDialogs.source).toContain('meetingTitle={meeting.title}');
    expect(meetingActionDialogs.source).toContain('onOpenChange={onShareOpenChange}');
    expect(meetingActionDialogs.source).toContain('ref={shareTriggerRef}');
    expect(meetingActionDialogs.source).toContain('className="sr-only"');
    expect(meetingActionDialogs.source).toContain('onClick={(event) => event.stopPropagation()}');
  });

  it('meeting details mobile actions keep share trigger and default-open contracts', () => {
    const mobileMeetingActions = readSource('src/pages/dashboard/meeting/view/ui/MobileMeetingActions.tsx');

    expect(mobileMeetingActions.source).toContain("import { ShareMeetingDialog } from '@/features/share';");
    expect(mobileMeetingActions.source).toContain('if (defaultShareOpen && !hasOpenedShareRef.current) {');
    expect(mobileMeetingActions.source).toContain('queueMicrotask(() => shareTriggerRef.current?.click());');
    expect(mobileMeetingActions.source).toContain('<ShareMeetingDialog');
    expect(mobileMeetingActions.source).toContain('meetingId={meeting.id}');
    expect(mobileMeetingActions.source).toContain('meetingTitle={meeting.title}');
    expect(mobileMeetingActions.source).toContain('<Button ref={shareTriggerRef}>');
    expect(mobileMeetingActions.source).toContain("t('view.mobile_actions.share')");
  });

  it('share dialog keeps centralized submit orchestration for mobile and desktop shells', () => {
    const shareDialog = readSource('src/features/share/ShareMeetingDialog.tsx');

    expect(shareDialog.source).toContain("import { useIsMobile } from '@/shared/hooks';");
    expect(shareDialog.source).not.toContain("from '@/shared/hooks/useMobile/useMobile'");
    expect(shareDialog.source).toContain("import { useDownloadMeetingShare } from './model/api/use-download-meeting-share';");
    expect(shareDialog.source).toContain(
      "import { useSendMeetingShareEmail } from './model/api/use-send-meeting-share-email';",
    );
    expect(shareDialog.source).toContain('createShareMeetingDialogSubmitPlan');
    expect(shareDialog.source).toContain('createShareMeetingDialogSubmitExecution');
    expect(shareDialog.source).toContain('createShareMeetingDialogFormState');
    expect(shareDialog.source).toContain('const submitPlan = createShareMeetingDialogSubmitPlan({');
    expect(shareDialog.source).toContain(
      'const submitExecution = createShareMeetingDialogSubmitExecution(submitPlan, {',
    );
    expect(shareDialog.source).toContain('await toast.promise(submitExecution.requestPromise, {');
    expect(shareDialog.source).toContain('submitExecution.onSuccess?.(submitPlan.payload);');
    expect(shareDialog.source).toContain('<ShareMeetingDialogForm');
    expect(shareDialog.source).toContain('<ShareMeetingDialogSubmitButton');
    expect(shareDialog.source).toContain('<Drawer');
    expect(shareDialog.source).toContain('<Dialog');
  });

  it('share api hooks keep email/download request contracts', () => {
    const sendEmailHook = readSource('src/features/share/model/api/use-send-meeting-share-email.ts');
    const downloadHook = readSource('src/features/share/model/api/use-download-meeting-share.ts');

    expect(sendEmailHook.source).toContain("from '../share-boundary';");
    expect(sendEmailHook.source).toContain('requestShareMeetingEmail');
    expect(sendEmailHook.source).toContain('await requestShareMeetingEmail({');
    expect(sendEmailHook.source).toContain('const trimmedEmail = email.trim();');
    expect(sendEmailHook.source).toContain("throw new Error('Email is required');");
    expect(sendEmailHook.source).toContain('resolveShareFileName(fileType)');
    expect(sendEmailHook.source).toContain('resolveShareFileFormat(format, fileType)');
    expect(sendEmailHook.source).not.toContain("from '@/shared/api/request-client'");

    expect(downloadHook.source).toContain("from '../share-boundary';");
    expect(downloadHook.source).toContain('const path = `/api/v1/meeting/${meetingId}/share/download/`;');
    expect(downloadHook.source).toContain('const token = readShareMeetingAccessToken();');
    expect(downloadHook.source).toContain('const shareApiBaseUrl = readShareApiBaseUrl();');
    expect(downloadHook.source).toContain("Accept: 'application/octet-stream',");
    expect(downloadHook.source).toContain('const response = await fetch(url, {');
    expect(downloadHook.source).not.toContain("from '@/shared/api/request-client'");
  });

  it('share form submodules keep action/file/format/email composition contracts', () => {
    const shareForm = readSource('src/features/share/modules/ShareMeetingDialogForm.tsx');
    const emailField = readSource('src/features/share/modules/EmailField.tsx');

    expect(shareForm.source).toContain("const isEmailAction = action === 'email';");
    expect(shareForm.source).toContain('<ActionSelector value={action} onChange={onActionChange} />');
    expect(shareForm.source).toContain('<FileTypeToggle value={fileType} onChange={onFileTypeChange} />');
    expect(shareForm.source).toContain('<FormatToggle value={format} onChange={onFormatChange} />');
    expect(shareForm.source).toContain(
      '<EmailField value={email} onChange={onEmailChange} isVisible={isEmailAction} />',
    );

    expect(emailField.source).toContain('if (!isVisible) {');
    expect(emailField.source).toContain('return null;');
    expect(emailField.source).toContain('type="email"');
  });

  it('share feature public boundary keeps single dialog export contract', () => {
    const shareIndex = readSource('src/features/share/index.ts');

    expect(shareIndex.source).toContain(
      '// MeetingActionDialogs (feat/meetings), MobileMeetingActions (page/dashboard/meeting/view)',
    );
    expect(shareIndex.source).toContain("export { ShareMeetingDialog } from './ShareMeetingDialog';");
  });
});
