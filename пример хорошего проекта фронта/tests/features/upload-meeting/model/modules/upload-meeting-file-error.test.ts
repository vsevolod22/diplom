const formatUploadMeetingErrorMessageMock = jest.fn();
const translateUploadMeetingErrorMock = jest.fn();

jest.mock('@/features/upload-meeting/model/api/format-upload-meeting-error', () => ({
  formatUploadMeetingErrorMessage: (...args: unknown[]) => formatUploadMeetingErrorMessageMock(...args),
}));

jest.mock('@/features/upload-meeting/model/shared-boundary', () => ({
  translateUploadMeetingError: (...args: unknown[]) => translateUploadMeetingErrorMock(...args),
}));

import { getUploadMeetingFileErrorMessage } from '@/features/upload-meeting/model/modules/upload-meeting-file-error';

describe('getUploadMeetingFileErrorMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    formatUploadMeetingErrorMessageMock.mockReturnValue(undefined);
    translateUploadMeetingErrorMock.mockImplementation((key: string) => key);
  });

  it('returns undefined for empty error payload', () => {
    expect(getUploadMeetingFileErrorMessage(undefined)).toBeUndefined();
    expect(formatUploadMeetingErrorMessageMock).not.toHaveBeenCalled();
  });

  it('returns native Error message without formatter fallback', () => {
    const result = getUploadMeetingFileErrorMessage(new Error('upload failed'));

    expect(result).toBe('upload failed');
    expect(formatUploadMeetingErrorMessageMock).not.toHaveBeenCalled();
  });

  it('formats detail field through upload error formatter adapter', () => {
    formatUploadMeetingErrorMessageMock.mockReturnValueOnce('file_id: Не найдено');

    const result = getUploadMeetingFileErrorMessage({
      detail: [{ loc: ['body', 'file_id'], msg: 'Not Found', type: 'value_error' }],
    });

    expect(formatUploadMeetingErrorMessageMock).toHaveBeenCalledWith([
      { loc: ['body', 'file_id'], msg: 'Not Found', type: 'value_error' },
    ]);
    expect(result).toBe('file_id: Не найдено');
  });

  it('falls back to translated generic upload error message', () => {
    const result = getUploadMeetingFileErrorMessage({ detail: 'Unknown failure' });

    expect(formatUploadMeetingErrorMessageMock).toHaveBeenCalledWith('Unknown failure');
    expect(translateUploadMeetingErrorMock).toHaveBeenCalledWith('upload.errors.generic');
    expect(result).toBe('upload.errors.generic');
  });
});
