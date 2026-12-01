import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const uploadMeetingRoot = path.resolve(repoRoot, 'src/features/upload-meeting');
const uploadMeetingPagesRoot = path.resolve(repoRoot, 'src/pages/dashboard/meeting/upload');

const uploadCurrentUserAdapterPath = path.resolve(
  uploadMeetingRoot,
  'model/adapters/upload-meeting-current-user.auth-adapter.ts',
);
const uploadPageModelPath = path.resolve(
  uploadMeetingPagesRoot,
  'model/hooks/use-create-meetings-page-upload-model.ts',
);

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const targetPath = path.resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(targetPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(targetPath);
    }
  }

  return files;
};

describe('TASK-164 upload meeting stack integration contracts', () => {
  it('keeps /meetings/upload shell wiring and modal composition stable', () => {
    const uploadMeetingPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');

    expect(uploadMeetingPage.source).toContain(
      "import { UploadMeetingDialog } from '@/features/upload-meeting';",
    );
    expect(uploadMeetingPage.source).toContain('<MeetingFormShell');
    expect(uploadMeetingPage.source).toContain('onClick={openUploadDialog}');
    expect(uploadMeetingPage.source).toContain("variant={isFileAttached ? 'secondary' : 'default'}");
    expect(uploadMeetingPage.source).toContain('<UploadMeetingDialog {...uploadDialogProps} />');
    expect(uploadMeetingPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(uploadMeetingPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(uploadMeetingPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');
  });

  it('keeps upload page model guard flow, dialog state and continue-too-early contracts', () => {
    const uploadPageModel = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    );
    const meetingDialogs = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-meeting-dialogs.ts',
    );
    const uploadSubmit = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-upload-meeting-submit.ts',
    );

    expect(uploadPageModel.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(uploadPageModel.source).toContain('const { user } = useCurrentUser();');
    expect(uploadPageModel.source).toContain('const handleUploadMeeting = useUploadMeetingSubmit({');
    expect(uploadPageModel.source).toContain('const handleContinueTooEarly = useCallback(() => {');
    expect(uploadPageModel.source).toContain('...buildUploadMeetingBasePayload(formData),');
    expect(uploadPageModel.source).toContain('navigate(`/meetings/${editingMeetingId}`, {');
    expect(uploadPageModel.source).toContain('state: { preferProjectsBackNavigation: true },');

    expect(uploadSubmit.source).toContain('if (!meetingUploadFile) {');
    expect(uploadSubmit.source).toContain(
      "toast.error(translate('view.upload.toast.attach_file_required'));",
    );
    expect(uploadSubmit.source).toContain('if (!userId) {');
    expect(uploadSubmit.source).toContain("toast.error(translate('view.upload.toast.user_missing'));");
    expect(uploadSubmit.source).toContain(
      'const { mediaFormat, fileType } = detectMediaAttributes(meetingUploadFile);',
    );
    expect(uploadSubmit.source).toContain('await submitMeeting(formData, {');
    expect(uploadSubmit.source).toContain('doTranscribe: false,');

    expect(meetingDialogs.source).toContain(
      'const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);',
    );
    expect(meetingDialogs.source).toContain(
      'const [meetingUploadFile, setMeetingUploadFile] = useState<File | null>(null);',
    );
    expect(meetingDialogs.source).toContain('const uploadDialogProps = {');
    expect(meetingDialogs.source).toContain('open: isUploadDialogOpen,');
    expect(meetingDialogs.source).toContain('onOpenChange: setIsUploadDialogOpen,');
    expect(meetingDialogs.source).toContain('value: meetingUploadFile,');
    expect(meetingDialogs.source).toContain('onChange: setMeetingUploadFile,');
    expect(meetingDialogs.source).toContain('const uploadButtonLabel = meetingUploadFile');
  });

  it('keeps meeting mutation sequence and S2 payload decomposition active', () => {
    const meetingMutations = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts',
    );
    const payloadModule = readSource(
      'src/pages/dashboard/meeting/upload/model/modules/upload-meeting-form-payload.ts',
    );

    expect(meetingMutations.source).toContain("from '../modules/upload-meeting-form-payload';");
    expect(meetingMutations.source).toContain(
      'const payload = buildUploadMeetingMutationPayload(data, participants);',
    );
    expect(meetingMutations.source).toContain('await uploadMeetingFileAsync({');
    expect(meetingMutations.source).toContain('if (isNewMeeting && meetingId) {');
    expect(meetingMutations.source).toContain('await deleteMeetingAsync(meetingId).catch(() => undefined);');
    expect(meetingMutations.source).toContain('onSuccess(meetingId);');

    expect(payloadModule.source).toContain('export const buildUploadMeetingBasePayload =');
    expect(payloadModule.source).toContain('export const collectUploadMeetingMemberIds =');
    expect(payloadModule.source).toContain('export const buildUploadMeetingMutationPayload =');
  });

  it('keeps shared boundary isolated while auth stays on the page owner import', () => {
    const sharedBoundary = readSource('src/features/upload-meeting/model/shared-boundary.ts');

    expect(sharedBoundary.source).toContain('import { kubbAuthRequestClient');
    expect(sharedBoundary.source).toContain("import i18n from '@/shared/config/i18n/i18n';");
    expect(sharedBoundary.source).toContain('export const requestUploadMeetingApi');
    expect(sharedBoundary.source).toContain('export const translateUploadMeetingError');
    expect(sharedBoundary.source).toContain('export const translateUploadMeetingAuthError');
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);
    expect(fs.existsSync(uploadCurrentUserAdapterPath)).toBe(false);

    const sourceFiles = [
      ...collectSourceFiles(uploadMeetingRoot),
      ...collectSourceFiles(uploadMeetingPagesRoot),
    ].filter(
      (filePath) =>
        filePath !== path.resolve(uploadMeetingRoot, 'model/shared-boundary.ts') &&
        filePath !== uploadPageModelPath,
    );

    const forbiddenLineMatchers = [
      "from '@/shared/api/request-client'",
      'from "@/shared/api/request-client"',
      "from '@/shared/config/i18n/i18n'",
      'from "@/shared/config/i18n/i18n"',
    ];

    const violations = sourceFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenLineMatchers.some((pattern) => line.trim().includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('keeps upload feature public API and downstream adapter imports explicit', () => {
    const uploadFeatureIndex = readSource('src/features/upload-meeting/index.ts');
    const meetingsUploadAdapter = readSource(
      'src/features/meetings/media/model/hooks/use-upload-meeting-file.ts',
    );
    const meetingMutations = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts',
    );

    expect(uploadFeatureIndex.source).toContain(
      "export { UploadMeetingDialog } from './modules/UploadMeetingDialog/UploadMeetingDialog';",
    );
    expect(uploadFeatureIndex.source).toContain('useUploadMeetingFile');
    expect(uploadFeatureIndex.source).toContain('type UploadMeetingFileOptions');
    expect(uploadFeatureIndex.source).not.toContain('useUploadMeetingCurrentUser');

    expect(meetingsUploadAdapter.source).toContain("from '@/features/upload-meeting';");
    expect(meetingsUploadAdapter.source).not.toContain(
      "from '@/features/upload-meeting/model/api/use-upload-meeting-file'",
    );

    expect(meetingMutations.source).toContain(
      "import { useUploadMeetingFile } from '@/features/upload-meeting';",
    );
  });
});
