import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const shareRoot = path.resolve(repoRoot, 'src/features/share');
const shareAdapterPath = path.resolve(shareRoot, 'model/adapters/share-api.shared-adapter.ts');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const collectSourceFiles = (dirPath: string): string[] => {
  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectSourceFiles(targetPath);
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    return isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-161 share stack integration contracts', () => {
  it('keeps meetings list/details entrypoints wired to ShareMeetingDialog contracts', () => {
    const meetingActionDialogs = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingActionDialogs.tsx');
    const mobileMeetingActions = readSource('src/pages/dashboard/meeting/view/ui/MobileMeetingActions.tsx');

    expect(meetingActionDialogs.source).toContain("import { ShareMeetingDialog } from '@/features/share';");
    expect(meetingActionDialogs.source).toContain('<ShareMeetingDialog');
    expect(meetingActionDialogs.source).toContain('meetingId={meeting.id}');
    expect(meetingActionDialogs.source).toContain('meetingTitle={meeting.title}');
    expect(meetingActionDialogs.source).toContain('onOpenChange={onShareOpenChange}');
    expect(meetingActionDialogs.source).toContain('className="sr-only"');
    expect(meetingActionDialogs.source).toContain('onClick={(event) => event.stopPropagation()}');

    expect(mobileMeetingActions.source).toContain("import { ShareMeetingDialog } from '@/features/share';");
    expect(mobileMeetingActions.source).toContain('if (defaultShareOpen && !hasOpenedShareRef.current) {');
    expect(mobileMeetingActions.source).toContain('queueMicrotask(() => shareTriggerRef.current?.click());');
    expect(mobileMeetingActions.source).toContain('<ShareMeetingDialog');
    expect(mobileMeetingActions.source).toContain('meetingId={meeting.id}');
    expect(mobileMeetingActions.source).toContain('meetingTitle={meeting.title}');
    expect(mobileMeetingActions.source).toContain('<Button ref={shareTriggerRef}>');
  });

  it('keeps share dialog orchestration aligned with S2 reducer and submit-executor modules', () => {
    const shareDialog = readSource('src/features/share/ShareMeetingDialog.tsx');

    expect(shareDialog.source).toContain('useReducer(');
    expect(shareDialog.source).toContain('shareMeetingDialogFormReducer');
    expect(shareDialog.source).toContain('createShareMeetingDialogResetAction(defaultValues)');
    expect(shareDialog.source).toContain('createShareMeetingDialogSubmitPlan');
    expect(shareDialog.source).toContain('createShareMeetingDialogSubmitExecution');
    expect(shareDialog.source).toContain('const submitExecution = createShareMeetingDialogSubmitExecution(submitPlan, {');
    expect(shareDialog.source).toContain('await toast.promise(submitExecution.requestPromise, {');
    expect(shareDialog.source).toContain('submitExecution.onSuccess?.(submitPlan.payload);');
    expect(shareDialog.source).toContain('<Drawer open={open} onOpenChange={handleOpenChange}>');
    expect(shareDialog.source).toContain('<Dialog open={open} onOpenChange={handleOpenChange}>');
  });

  it('keeps share API integration behind boundary facade and dedicated shared adapter', () => {
    const sendEmailHook = readSource('src/features/share/model/api/use-send-meeting-share-email.ts');
    const downloadHook = readSource('src/features/share/model/api/use-download-meeting-share.ts');
    const boundary = readSource('src/features/share/model/share-boundary.ts');
    const adapter = readSource('src/features/share/model/adapters/share-api.shared-adapter.ts');

    expect(sendEmailHook.source).toContain("from '../share-boundary';");
    expect(downloadHook.source).toContain("from '../share-boundary';");
    expect(boundary.source).toContain('export const requestShareMeetingEmail = sendShareMeetingEmailRequest;');
    expect(boundary.source).toContain('export const readShareMeetingAccessToken = getShareMeetingAccessToken;');
    expect(boundary.source).toContain('export const readShareApiBaseUrl = getShareApiBaseUrl;');

    expect(adapter.source).toContain("import { getAuthMiddlewareAccessToken } from '@/shared/api/request-client';");
    expect(adapter.source).toContain("import { kubbAuthRequestClient } from '@/shared/api/request-client';");
    expect(adapter.source).toContain("import { API_CONFIG } from '@/shared/api/config';");

    const forbiddenPatterns = [
      "from '@/shared/api/request-client'",
      'from "@/shared/api/request-client"',
      "from '@/shared/api/request-client'",
      'from "@/shared/api/request-client"',
      "from '@/shared/api/config'",
      'from "@/shared/api/config"',
    ];

    const nonAdapterFiles = collectSourceFiles(shareRoot).filter((filePath) => filePath !== shareAdapterPath);

    const violations = nonAdapterFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPatterns.some((pattern) => line.includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('keeps share public API and local form composition contracts stable', () => {
    const shareIndex = readSource('src/features/share/index.ts');
    const shareForm = readSource('src/features/share/modules/ShareMeetingDialogForm.tsx');

    expect(shareIndex.source).toContain(
      '// MeetingActionDialogs (feat/meetings), MobileMeetingActions (page/dashboard/meeting/view)',
    );
    expect(shareIndex.source).toContain("export { ShareMeetingDialog } from './ShareMeetingDialog';");
    expect(shareForm.source).toContain('<ActionSelector value={action} onChange={onActionChange} />');
    expect(shareForm.source).toContain('<FileTypeToggle value={fileType} onChange={onFileTypeChange} />');
    expect(shareForm.source).toContain('<FormatToggle value={format} onChange={onFormatChange} />');
    expect(shareForm.source).toContain('<EmailField value={email} onChange={onEmailChange} isVisible={isEmailAction} />');
  });
});
