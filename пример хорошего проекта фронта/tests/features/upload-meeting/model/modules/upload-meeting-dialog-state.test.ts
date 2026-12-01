import {
  getUploadMeetingDialogFiles,
  getUploadMeetingDropzoneTitleKey,
  pickUploadMeetingDialogFile,
} from '@/features/upload-meeting/model/modules/upload-meeting-dialog-state';

describe('upload-meeting-dialog-state', () => {
  it('builds file list from nullable single file value', () => {
    const file = new Blob(['audio']) as unknown as File;

    expect(getUploadMeetingDialogFiles(null)).toEqual([]);
    expect(getUploadMeetingDialogFiles(file)).toEqual([file]);
  });

  it('picks last file from next files payload', () => {
    const first = new Blob(['first']) as unknown as File;
    const second = new Blob(['second']) as unknown as File;

    expect(pickUploadMeetingDialogFile([])).toBeNull();
    expect(pickUploadMeetingDialogFile([first, second])).toBe(second);
  });

  it('returns translation key for uploaded and placeholder states', () => {
    expect(getUploadMeetingDropzoneTitleKey(false)).toBe('upload.drop.placeholder');
    expect(getUploadMeetingDropzoneTitleKey(true)).toBe('upload.drop.uploaded');
  });
});
