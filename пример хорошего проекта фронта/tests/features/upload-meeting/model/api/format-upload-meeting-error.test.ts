const translateUploadMeetingAuthErrorMock = jest.fn();

jest.mock('@/features/upload-meeting/model/shared-boundary', () => ({
  translateUploadMeetingAuthError: (...args: unknown[]) => translateUploadMeetingAuthErrorMock(...args),
}));

import { formatUploadMeetingErrorMessage } from '@/features/upload-meeting/model/api/format-upload-meeting-error';

describe('formatUploadMeetingErrorMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    translateUploadMeetingAuthErrorMock.mockImplementation(
      (_key: string, fallback: string) => fallback,
    );
  });

  it('returns undefined for empty detail', () => {
    expect(formatUploadMeetingErrorMessage(undefined)).toBeUndefined();
  });

  it('translates known string errors via fallback dictionary', () => {
    expect(formatUploadMeetingErrorMessage('Not Found')).toBe('Не найдено');
  });

  it('formats validation error array with field names', () => {
    const detail = [{ loc: ['body', 'file_id'], msg: 'Not Found', type: 'value_error' }];

    expect(formatUploadMeetingErrorMessage(detail)).toBe('file_id: Не найдено');
  });

  it('joins string arrays and keeps unknown messages unchanged', () => {
    const detail = ['Forbidden', 'Custom upload error'];

    expect(formatUploadMeetingErrorMessage(detail)).toBe('Доступ запрещен, Custom upload error');
  });
});
