const kubbAuthRequestClientMock = jest.fn();

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: (...args: unknown[]) => kubbAuthRequestClientMock(...args),
}));

jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    language: 'ru',
    getFixedT: () => (key: string) => key,
  },
}));

import {
  finishUploadMeetingFile,
  requestUploadMeetingPresignedUrl,
  uploadMeetingFileToStorage,
} from '@/features/upload-meeting/model/modules/upload-meeting-file-pipeline';

describe('upload-meeting-file-pipeline', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    fetchMock.mockResolvedValue({ ok: true });
    (globalThis as { fetch?: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
  });

  it('requests presigned url with expected params and normalizes upload request', async () => {
    kubbAuthRequestClientMock.mockResolvedValueOnce({
      data: {
        url: 'https://storage.example/upload',
        fields: { key: 'audio-key' },
      },
    });

    const result = await requestUploadMeetingPresignedUrl({
      meetingId: 'meeting-1',
      fileId: 'file-1',
      mediaFormat: 'mp3',
      fileType: 'audio',
    });

    expect(kubbAuthRequestClientMock).toHaveBeenCalledWith({
      method: 'GET',
      url: '/api/v1/meeting/meeting-1/file-upload/',
      params: {
        file_id: 'file-1',
        media_format: 'mp3',
        file_type: 'audio',
      },
    });
    expect(result).toEqual({
      uploadUrl: 'https://storage.example/upload',
      fields: { key: 'audio-key' },
    });
  });

  it('throws translated error when presigned request fails', async () => {
    kubbAuthRequestClientMock.mockRejectedValueOnce(new Error('network'));

    await expect(
      requestUploadMeetingPresignedUrl({
        meetingId: 'meeting-2',
        fileId: 'file-2',
      }),
    ).rejects.toThrow('upload.errors.presigned');
  });

  it('throws translated error when presigned response does not contain upload url', async () => {
    kubbAuthRequestClientMock.mockResolvedValueOnce({ data: {} });

    await expect(
      requestUploadMeetingPresignedUrl({
        meetingId: 'meeting-3',
        fileId: 'file-3',
      }),
    ).rejects.toThrow('upload.errors.missing_url');
  });

  it('uploads with POST and FormData when presigned fields are present', async () => {
    const file = new Blob(['audio']) as unknown as File;
    await uploadMeetingFileToStorage(
      {
        uploadUrl: 'https://storage.example/post',
        fields: { key: 'value' },
      },
      file,
    );

    expect(fetchMock).toHaveBeenCalledWith('https://storage.example/post', expect.anything());
    const request = fetchMock.mock.calls[0][1] as { method?: string; body?: unknown };
    expect(request.method).toBe('POST');
    expect(request.body instanceof FormData).toBe(true);
  });

  it('uploads with PUT and explicit content-type when no presigned fields are provided', async () => {
    const file = new Blob(['audio']) as unknown as File;
    await uploadMeetingFileToStorage(
      {
        uploadUrl: 'https://storage.example/put',
      },
      file,
    );

    expect(fetchMock).toHaveBeenCalledWith('https://storage.example/put', {
      method: 'PUT',
      body: file,
      headers: {
        'Content-Type': 'application/octet-stream',
      },
    });
  });

  it('throws translated error when upload request to storage fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false });

    await expect(
      uploadMeetingFileToStorage(
        {
          uploadUrl: 'https://storage.example/fail',
        },
        new Blob(['audio']) as unknown as File,
      ),
    ).rejects.toThrow('upload.errors.storage');
  });

  it('finalizes upload and returns response payload', async () => {
    kubbAuthRequestClientMock.mockResolvedValueOnce({ data: { status: 'queued' } });

    const result = await finishUploadMeetingFile({
      meetingId: 'meeting-4',
      fileId: 'file-4',
    });

    expect(kubbAuthRequestClientMock).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/v1/meeting/meeting-4/file-upload/finish/',
      params: {
        file_id: 'file-4',
      },
    });
    expect(result).toEqual({ status: 'queued' });
  });

  it('throws translated error when upload finalization fails', async () => {
    kubbAuthRequestClientMock.mockRejectedValueOnce(new Error('network'));

    await expect(
      finishUploadMeetingFile({
        meetingId: 'meeting-5',
        fileId: 'file-5',
      }),
    ).rejects.toThrow('upload.errors.finish');
  });
});
