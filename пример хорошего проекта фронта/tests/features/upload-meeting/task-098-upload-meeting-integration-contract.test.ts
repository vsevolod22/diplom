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

describe('TASK-098 upload-meeting integration contracts on key pages', () => {
  it('upload page keeps upload dialog public API wiring in shell modals', () => {
    const uploadMeetingPage = readSource('src/pages/dashboard/meeting/upload/UploadMeetingPage.tsx');

    expect(uploadMeetingPage.source).toContain("import { UploadMeetingDialog } from '@/features/upload-meeting';");
    expect(uploadMeetingPage.source).toContain('<MeetingFormShell');
    expect(uploadMeetingPage.source).toContain('onClick={openUploadDialog}');
    expect(uploadMeetingPage.source).toContain("variant={isFileAttached ? 'secondary' : 'default'}");
    expect(uploadMeetingPage.source).toContain('<UploadMeetingDialog {...uploadDialogProps} />');
    expect(uploadMeetingPage.source).toContain('<CreateProjectDialog {...createProjectDialogProps} />');
    expect(uploadMeetingPage.source).toContain('<EditReviewDialog {...editReviewDialogProps} />');
    expect(uploadMeetingPage.source).toContain('<UnsavedChangesDialog {...unsavedDialogProps} />');
  });

  it('upload page model and dialog state hook keep attach guards and selection contracts', () => {
    const uploadPageModel = readSource(
      'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    );
    const meetingDialogs = readSource('src/pages/dashboard/meeting/upload/model/hooks/use-meeting-dialogs.ts');
    const uploadSubmit = readSource('src/pages/dashboard/meeting/upload/model/hooks/use-upload-meeting-submit.ts');

    expect(uploadPageModel.source).toContain('const { openUploadDialog, uploadButtonLabel, uploadDialogProps');
    expect(uploadPageModel.source).toContain('const handleUploadMeeting = useUploadMeetingSubmit({');
    expect(uploadPageModel.source).toContain('primaryActionDisabled: !isValid || !isFileAttached || isSubmitting,');

    expect(uploadSubmit.source).toContain('if (!meetingUploadFile) {');
    expect(uploadSubmit.source).toContain("toast.error(translate('view.upload.toast.attach_file_required'));");
    expect(uploadSubmit.source).toContain('if (!userId) {');
    expect(uploadSubmit.source).toContain("toast.error(translate('view.upload.toast.user_missing'));");
    expect(uploadSubmit.source).toContain('const { mediaFormat, fileType } = detectMediaAttributes(meetingUploadFile);');
    expect(uploadSubmit.source).toContain('await submitMeeting(formData, {');
    expect(uploadSubmit.source).toContain('doTranscribe: false,');

    expect(meetingDialogs.source).toContain('const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);');
    expect(meetingDialogs.source).toContain('const [meetingUploadFile, setMeetingUploadFile] = useState<File | null>(null);');
    expect(meetingDialogs.source).toContain('const uploadDialogProps = {');
    expect(meetingDialogs.source).toContain('open: isUploadDialogOpen,');
    expect(meetingDialogs.source).toContain('onOpenChange: setIsUploadDialogOpen,');
    expect(meetingDialogs.source).toContain('value: meetingUploadFile,');
    expect(meetingDialogs.source).toContain('onChange: setMeetingUploadFile,');
  });

  it('meeting mutations keep create-update-upload sequence with rollback cleanup', () => {
    const meetingMutations = readSource('src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts');

    expect(meetingMutations.source).toContain(
      "import { useUploadMeetingFile } from '@/features/upload-meeting';",
    );
    expect(meetingMutations.source).toContain('const isSubmitting = (editingMeetingId ? isUpdatePending : isCreatePending) || isUploadPending;');
    expect(meetingMutations.source).toContain("throw new Error(t('view.upload.errors.missing_meeting_id'));");
    expect(meetingMutations.source).toContain('await uploadMeetingFileAsync({');
    expect(meetingMutations.source).toContain('meetingId,');
    expect(meetingMutations.source).toContain('file,');
    expect(meetingMutations.source).toContain('fileId,');
    expect(meetingMutations.source).toContain('forUserId,');
    expect(meetingMutations.source).toContain('if (isNewMeeting && meetingId) {');
    expect(meetingMutations.source).toContain('await deleteMeetingAsync(meetingId).catch(() => undefined);');
    expect(meetingMutations.source).toContain('onSuccess(meetingId);');
  });

  it('upload hook and pipeline keep presigned-storage-finish contracts', () => {
    const uploadHook = readSource('src/features/upload-meeting/model/api/use-upload-meeting-file.ts');
    const uploadPipeline = readSource('src/features/upload-meeting/model/modules/upload-meeting-file-pipeline.ts');
    const uploadDialog = readSource('src/features/upload-meeting/modules/UploadMeetingDialog/UploadMeetingDialog.tsx');

    expect(uploadHook.source).toContain('requestUploadMeetingPresignedUrl(options)');
    expect(uploadHook.source).toContain('uploadMeetingFileToStorage(uploadRequest, options.file)');
    expect(uploadHook.source).toContain('finishUploadMeetingFile(options)');
    expect(uploadHook.source).toContain('getUploadMeetingFileErrorMessage');

    expect(uploadPipeline.source).toContain("url: `/api/v1/meeting/${encodeURIComponent(meetingId)}/file-upload/`,");
    expect(uploadPipeline.source).toContain('method: \'POST\',');
    expect(uploadPipeline.source).toContain('method: \'PUT\',');
    expect(uploadPipeline.source).toContain("'Content-Type': contentType,");
    expect(uploadPipeline.source).toContain("url: `/api/v1/meeting/${encodeURIComponent(meetingId)}/file-upload/finish/`,");

    expect(uploadDialog.source).toContain('getUploadMeetingDialogFiles');
    expect(uploadDialog.source).toContain('pickUploadMeetingDialogFile');
    expect(uploadDialog.source).toContain('getUploadMeetingDropzoneTitleKey(Boolean(value))');
    expect(uploadDialog.source).toContain('<UploadMeetingFileItem');
  });

  it('upload-meeting public boundary and meetings adapter import contracts stay explicit', () => {
    const uploadMeetingIndex = readSource('src/features/upload-meeting/index.ts');
    const meetingUploadAdapter = readSource(
      'src/features/meetings/media/use-upload-meeting-file.ts',
    );
    const uploadErrorModule = readSource('src/features/upload-meeting/model/modules/upload-meeting-file-error.ts');

    expect(uploadMeetingIndex.source).toContain("export { UploadMeetingDialog } from './modules/UploadMeetingDialog/UploadMeetingDialog';");
    expect(uploadMeetingIndex.source).toContain('useUploadMeetingFile');
    expect(uploadMeetingIndex.source).toContain('type UploadMeetingFileOptions');

    expect(meetingUploadAdapter.source).toContain("from '@/features/upload-meeting';");
    expect(meetingUploadAdapter.source).not.toContain("from '@/features/upload-meeting/model/api/use-upload-meeting-file'");

    expect(uploadErrorModule.source).toContain(
      "import { formatUploadMeetingErrorMessage } from '../api/format-upload-meeting-error';",
    );
    expect(uploadErrorModule.source).not.toContain("from '@/features/auth/model/api/utils/format-error'");
  });
});
