import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../');
const fileUploadRoot = path.resolve(repoRoot, 'src/shared/ui/FileUpload');
const editableRoot = path.resolve(repoRoot, 'src/shared/ui/Editable');

const fileUploadBoundaryPath = path.resolve(fileUploadRoot, 'model/file-upload-shared-boundary.ts');
const editableBoundaryPath = path.resolve(editableRoot, 'model/editable-shared-boundary.ts');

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
    return entry.isFile() && isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-170 file-upload + editable stack integration contracts', () => {
  it('keeps help-center and upload-meeting flows wired to shared FileUpload contracts', () => {
    const supportModalForm = readSource('src/features/help-center/modules/SupportModal/SupportModalForm.tsx');
    const supportFileUpload = readSource('src/features/help-center/ui/SupportFileUpload/SupportFileUpload.tsx');
    const uploadMeetingDialog = readSource(
      'src/features/upload-meeting/modules/UploadMeetingDialog/UploadMeetingDialog.tsx',
    );
    const uploadMeetingFileItem = readSource('src/features/upload-meeting/ui/UploadMeetingsFileItem.tsx');

    expect(supportModalForm.source).toContain('FileUpload,');
    expect(supportModalForm.source).toContain('FileUploadList,');
    expect(supportModalForm.source).toContain('FileUploadTrigger,');
    expect(supportModalForm.source).toContain('<FileUpload');
    expect(supportModalForm.source).toContain('<FileUploadList');
    expect(supportModalForm.source).toContain('<SupportFileUpload');
    expect(supportModalForm.source).toContain('<FileUploadTrigger asChild>');

    expect(supportFileUpload.source).toContain('FileUploadItem,');
    expect(supportFileUpload.source).toContain('FileUploadItemDelete,');
    expect(supportFileUpload.source).toContain('FileUploadItemPreview');
    expect(supportFileUpload.source).toContain('<FileUploadItem');
    expect(supportFileUpload.source).toContain('<FileUploadItemPreview');
    expect(supportFileUpload.source).toContain('<FileUploadItemDelete asChild>');

    expect(uploadMeetingDialog.source).toContain('FileUpload,');
    expect(uploadMeetingDialog.source).toContain('FileUploadDropzone,');
    expect(uploadMeetingDialog.source).toContain('FileUploadList,');
    expect(uploadMeetingDialog.source).toContain('FileUploadTrigger,');
    expect(uploadMeetingDialog.source).toContain('<FileUpload');
    expect(uploadMeetingDialog.source).toContain('<FileUploadDropzone');
    expect(uploadMeetingDialog.source).toContain('<FileUploadList>');
    expect(uploadMeetingDialog.source).toContain('<UploadMeetingFileItem');

    expect(uploadMeetingFileItem.source).toContain('FileUploadItem,');
    expect(uploadMeetingFileItem.source).toContain('FileUploadItemDelete,');
    expect(uploadMeetingFileItem.source).toContain('FileUploadItemPreview');
    expect(uploadMeetingFileItem.source).toContain('<FileUploadItem');
    expect(uploadMeetingFileItem.source).toContain('<FileUploadItemPreview');
    expect(uploadMeetingFileItem.source).toContain('<FileUploadItemDelete asChild>');
  });

  it('keeps FileUpload runtime wired to S2 store and transfer modules', () => {
    const fileUpload = readSource('src/shared/ui/FileUpload/FileUpload.tsx');
    const storeModule = readSource('src/shared/ui/FileUpload/model/store.ts');
    const fileModule = readSource('src/shared/ui/FileUpload/model/modules/file-upload-file.ts');
    const transferModule = readSource('src/shared/ui/FileUpload/model/modules/file-upload-transfer.ts');

    expect(fileUpload.source).toContain("from './model/store'");
    expect(fileUpload.source).toContain("from './model/modules/file-upload-file'");
    expect(fileUpload.source).toContain("from './model/modules/file-upload-transfer'");
    expect(fileUpload.source).toContain('assignFilesToInput(context.inputRef.current, files);');
    expect(fileUpload.source).toContain('const files = extractClipboardFiles(event.clipboardData?.items);');
    expect(fileUpload.source).toContain("store.dispatch({ type: 'SET_DRAG_OVER', dragOver: false });");

    expect(storeModule.source).toContain('export function createStore(');
    expect(storeModule.source).toContain('export function useStore<T>(');
    expect(storeModule.source).toContain("{ type: 'CLEAR' }");

    expect(fileModule.source).toContain('export function parseAcceptedFileTypes(');
    expect(fileModule.source).toContain('export function isFileTypeAccepted(');
    expect(fileModule.source).toContain('export function formatFileUploadBytes(');
    expect(fileModule.source).toContain('export function getFileUploadIcon(');

    expect(transferModule.source).toContain('export function assignFilesToInput(');
    expect(transferModule.source).toContain('export function extractClipboardFiles(');
  });

  it('keeps Editable integrations stable across transcript and time-entry consumers', () => {
    const transcriptTab = readSource('src/features/meetings/review/modules/EditReviewTabs/TranscriptTab.tsx');
    const timePicker = readSource('src/shared/ui/TimePicker/TimePicker.tsx');
    const meetingBasicInfo = readSource('src/features/meetings/form/ui/MeetingForm/MeetingBasicInfo.tsx');
    const todoDueDatePicker = readSource('src/features/meetings/todo/ui/TodoDueDatePicker/TodoDueDatePicker.tsx');

    expect(transcriptTab.source).toContain("import * as Editable from '@/shared/ui/Editable/Editable';");
    expect(transcriptTab.source).toContain('<Editable.Root');
    expect(transcriptTab.source).toContain('<Editable.Area');
    expect(transcriptTab.source).toContain('<Editable.Preview');
    expect(transcriptTab.source).toContain('<Editable.Input');

    expect(timePicker.source).toContain("import * as Editable from '@/shared/ui/Editable/Editable';");
    expect(timePicker.source).toContain('<Editable.Root');
    expect(timePicker.source).toContain('onValueChange={handleManualValueChange}');
    expect(timePicker.source).toContain('onSubmit={handleManualSubmit}');
    expect(timePicker.source).toContain('<Editable.Input');

    expect(meetingBasicInfo.source).toContain('TimePicker,');
    expect(meetingBasicInfo.source).toContain('<TimePicker');
    expect(todoDueDatePicker.source).toContain('TimePicker,');
    expect(todoDueDatePicker.source).toContain('<TimePicker');
  });

  it('keeps Editable runtime wired to lifecycle and interaction modules from S2', () => {
    const editable = readSource('src/shared/ui/Editable/Editable.tsx');
    const lifecycle = readSource('src/shared/ui/Editable/model/modules/editable-lifecycle.ts');
    const interactions = readSource('src/shared/ui/Editable/model/modules/editable-interactions.ts');
    const sharedIndex = readSource('src/shared/ui/index.ts');

    expect(editable.source).toContain("from './model/modules/editable-lifecycle'");
    expect(editable.source).toContain("from './model/modules/editable-interactions'");
    expect(editable.source).toContain('beginEditableSession');
    expect(editable.source).toContain('cancelEditableSession');
    expect(editable.source).toContain('submitEditableSession');
    expect(editable.source).toContain('shouldSubmitEditableOnBlur');

    expect(lifecycle.source).toContain('export function beginEditableSession(');
    expect(lifecycle.source).toContain('export function cancelEditableSession(');
    expect(lifecycle.source).toContain('export function submitEditableSession(');
    expect(interactions.source).toContain('export function shouldSubmitEditableOnBlur(');

    expect(sharedIndex.source).toContain("export { Editable } from './Editable/Editable';");
    expect(sharedIndex.source).toContain("export * from './FileUpload/FileUpload';");
    expect(sharedIndex.source).toContain("export * from './TimePicker/TimePicker';");
  });

  it('keeps deep shared imports isolated to local boundary files for FileUpload and Editable stacks', () => {
    const fileUploadForbiddenPatterns = ["from '@/shared/utils';", 'from "@/shared/utils";'];
    const editableForbiddenPatterns = [
      "from '@/shared/utils';",
      'from "@/shared/utils";',
      "from '@/shared/utils/composeRefs/composeRefs';",
      'from "@/shared/utils/composeRefs/composeRefs";',
      "from '@/shared/ui/VisuallyHiddenInput/VisuallyHiddenInput';",
      'from "@/shared/ui/VisuallyHiddenInput/VisuallyHiddenInput";',
    ];

    const fileUploadViolations = collectSourceFiles(fileUploadRoot)
      .filter((filePath) => filePath !== fileUploadBoundaryPath)
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => fileUploadForbiddenPatterns.some((pattern) => line.trim().includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    const editableViolations = collectSourceFiles(editableRoot)
      .filter((filePath) => filePath !== editableBoundaryPath)
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => editableForbiddenPatterns.some((pattern) => line.trim().includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(fileUploadViolations).toEqual([]);
    expect(editableViolations).toEqual([]);
  });
});
