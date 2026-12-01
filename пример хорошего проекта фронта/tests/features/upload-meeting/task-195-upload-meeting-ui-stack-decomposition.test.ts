import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-195 upload-meeting ui stack decomposition', () => {
  it('keeps upload dialog composition in local ui helpers without changing external contract', () => {
    const dialog = readSource('src/features/upload-meeting/modules/UploadMeetingDialog/UploadMeetingDialog.tsx');

    expect(dialog).toContain('const UploadMeetingDropzoneBody = ({ hasValue, translate }: UploadMeetingDropzoneBodyProps) => {');
    expect(dialog).toContain('getUploadMeetingDropzoneDescriptionKeys');
    expect(dialog).toContain('getUploadMeetingFileItemKey');
    expect(dialog).toContain('<UploadMeetingDropzoneBody hasValue={Boolean(value)} translate={t} />');
    expect(dialog).toContain('<UploadMeetingFileItem key={getUploadMeetingFileItemKey(file)} file={file} />');

    const dialogLoc = dialog.split('\n').length;
    expect(dialogLoc).toBeLessThanOrEqual(200);
  });

  it('extracts upload-meeting UI props contracts into model/modules and removes inline Props in TSX', () => {
    const stateModule = readSource('src/features/upload-meeting/model/modules/upload-meeting-dialog-state.ts');
    const dialog = readSource('src/features/upload-meeting/modules/UploadMeetingDialog/UploadMeetingDialog.tsx');
    const fileItem = readSource('src/features/upload-meeting/ui/UploadMeetingsFileItem.tsx');

    expect(stateModule).toContain('export interface UploadMeetingDialogProps');
    expect(stateModule).toContain('export interface UploadMeetingDropzoneBodyProps');
    expect(stateModule).toContain('export interface UploadMeetingFileItemProps');

    expect(dialog).toContain("from '../../model/modules/upload-meeting-dialog-state';");
    expect(fileItem).toContain("from '../model/modules/upload-meeting-dialog-state';");

    expect(dialog).not.toContain('interface UploadMeetingDialogProps');
    expect(fileItem).not.toContain('({ file }: { file: File })');
  });
});
