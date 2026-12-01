import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const uploadHookPath = path.resolve(repoRoot, 'src/features/upload-meeting/model/api/use-upload-meeting-file.ts');
const dialogPath = path.resolve(
  repoRoot,
  'src/features/upload-meeting/modules/UploadMeetingDialog/UploadMeetingDialog.tsx',
);
const pipelineModulePath = path.resolve(
  repoRoot,
  'src/features/upload-meeting/model/modules/upload-meeting-file-pipeline.ts',
);
const errorModulePath = path.resolve(
  repoRoot,
  'src/features/upload-meeting/model/modules/upload-meeting-file-error.ts',
);
const dialogStateModulePath = path.resolve(
  repoRoot,
  'src/features/upload-meeting/model/modules/upload-meeting-dialog-state.ts',
);

describe('TASK-097 upload-meeting internal decomposition contracts', () => {
  it('useUploadMeetingFile delegates upload pipeline and error mapping to model/modules', () => {
    const source = fs.readFileSync(uploadHookPath, 'utf8');

    expect(source).toContain("from '../modules/upload-meeting-file-pipeline';");
    expect(source).toContain("from '../modules/upload-meeting-file-error';");
    expect(source).toContain('requestUploadMeetingPresignedUrl');
    expect(source).toContain('uploadMeetingFileToStorage');
    expect(source).toContain('finishUploadMeetingFile');
    expect(source).toContain('getUploadMeetingFileErrorMessage');

    expect(source).not.toContain('const requestPresignedUrl = async');
    expect(source).not.toContain('const uploadToStorage = async');
    expect(source).not.toContain('const finishUpload = async');
    expect(source).not.toContain('const getErrorMessage = (error: unknown)');
  });

  it('UploadMeetingDialog reuses centralized dialog state helpers', () => {
    const source = fs.readFileSync(dialogPath, 'utf8');

    expect(source).toContain("from '../../model/modules/upload-meeting-dialog-state';");
    expect(source).toContain('getUploadMeetingDialogFiles');
    expect(source).toContain('pickUploadMeetingDialogFile');
    expect(source).toContain('getUploadMeetingDropzoneTitleKey');

    expect(source).not.toContain('const files = useMemo(() => (value ? [value] : []), [value]);');
    expect(source).not.toContain('const nextFile = nextFiles[nextFiles.length - 1] ?? null;');
  });

  it('upload-meeting model/modules expose reusable helper contracts', () => {
    const pipelineSource = fs.readFileSync(pipelineModulePath, 'utf8');
    const errorSource = fs.readFileSync(errorModulePath, 'utf8');
    const dialogStateSource = fs.readFileSync(dialogStateModulePath, 'utf8');

    expect(pipelineSource).toContain('export const requestUploadMeetingPresignedUrl');
    expect(pipelineSource).toContain('export const uploadMeetingFileToStorage');
    expect(pipelineSource).toContain('export const finishUploadMeetingFile');
    expect(errorSource).toContain('export const getUploadMeetingFileErrorMessage');
    expect(dialogStateSource).toContain('export const getUploadMeetingDialogFiles');
    expect(dialogStateSource).toContain('export const pickUploadMeetingDialogFile');
    expect(dialogStateSource).toContain('export const getUploadMeetingDropzoneTitleKey');
  });
});
