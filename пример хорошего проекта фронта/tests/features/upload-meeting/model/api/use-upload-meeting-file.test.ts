const useMutationMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();
const formatUploadMeetingErrorMessageMock = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useMutation: (config: unknown) => useMutationMock(config),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: (...args: unknown[]) => kubbAuthRequestClientMock(...args),
}));

jest.mock('@/features/upload-meeting/model/api/format-upload-meeting-error', () => ({
  formatUploadMeetingErrorMessage: (...args: unknown[]) => formatUploadMeetingErrorMessageMock(...args),
}));

jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    language: 'ru',
    getFixedT: () => (key: string) => key,
  },
}));

import { useUploadMeetingFile } from '@/features/upload-meeting/model/api/use-upload-meeting-file';

type MutationLike = {
  mutateAsync: jest.Mock<Promise<unknown>, [unknown]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  error?: unknown;
  data?: unknown;
};

type MutationConfigLike = {
  mutationFn: (variables: unknown) => Promise<unknown>;
};

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutateAsync: jest.fn(async () => ({})),
  isPending: false,
  isSuccess: false,
  isError: false,
  error: undefined,
  data: undefined,
  ...overrides,
});

const getMutationConfig = () => useMutationMock.mock.calls[0][0] as MutationConfigLike;

describe('useUploadMeetingFile', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    useMutationMock.mockReturnValue(createMutation());
    formatUploadMeetingErrorMessageMock.mockReturnValue(undefined);

    fetchMock.mockResolvedValue({ ok: true });
    (globalThis as { fetch?: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;
  });

  it('requests presigned URL via kubb client, uploads with form-data and finalizes upload', async () => {
    kubbAuthRequestClientMock
      .mockResolvedValueOnce({
        data: {
          url: 'https://storage.example/upload',
          fields: {
            key: 'file-key',
          },
        },
      })
      .mockResolvedValueOnce({ data: { id: 'file-1' } });

    useUploadMeetingFile();
    const mutationConfig = getMutationConfig();

    const result = await mutationConfig.mutationFn({
      meetingId: 'meeting-1',
      file: new Blob(['audio']) as unknown as File,
      fileId: 'file-1',
      forUserId: 'user-1',
      mediaFormat: 'mp3',
      fileType: 'audio',
    });

    expect(kubbAuthRequestClientMock).toHaveBeenNthCalledWith(1, {
      method: 'GET',
      url: '/api/v1/meeting/meeting-1/file-upload/',
      params: {
        file_id: 'file-1',
        media_format: 'mp3',
        file_type: 'audio',
      },
    });

    expect(fetchMock).toHaveBeenCalledWith('https://storage.example/upload', expect.anything());
    const uploadCallOptions = fetchMock.mock.calls[0][1] as { method?: string; body?: unknown };
    expect(uploadCallOptions.method).toBe('POST');
    expect(uploadCallOptions.body instanceof FormData).toBe(true);

    expect(kubbAuthRequestClientMock).toHaveBeenNthCalledWith(2, {
      method: 'POST',
      url: '/api/v1/meeting/meeting-1/file-upload/finish/',
      params: {
        file_id: 'file-1',
      },
    });

    expect(result).toEqual({
      uploadUrl: 'https://storage.example/upload',
      presignedFields: { key: 'file-key' },
      finishResponse: { id: 'file-1' },
    });
  });

  it('falls back to PUT upload when presigned response has no form fields', async () => {
    kubbAuthRequestClientMock
      .mockResolvedValueOnce({ data: 'https://storage.example/upload-put' })
      .mockResolvedValueOnce({ data: undefined });

    useUploadMeetingFile();
    const mutationConfig = getMutationConfig();

    await mutationConfig.mutationFn({
      meetingId: 'meeting-2',
      file: new Blob(['audio']) as unknown as File,
      fileId: 'file-2',
      forUserId: 'user-2',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://storage.example/upload-put',
      expect.objectContaining({
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
      }),
    );
  });

  it('exposes mutateAsync through uploadMeetingFileAsync', async () => {
    const mutation = createMutation();
    useMutationMock.mockReturnValue(mutation);

    const hook = useUploadMeetingFile();

    const options = {
      meetingId: 'meeting-3',
      file: new Blob(['audio']) as unknown as File,
      fileId: 'file-3',
      forUserId: 'user-3',
    };

    const typedOptions = options as Parameters<typeof hook.uploadMeetingFileAsync>[0];
    await hook.uploadMeetingFileAsync(typedOptions);

    expect(mutation.mutateAsync).toHaveBeenCalledWith(options);
  });

  it('throws translated presigned error when kubb request fails', async () => {
    kubbAuthRequestClientMock.mockRejectedValueOnce({ status: 500 });

    useUploadMeetingFile();
    const mutationConfig = getMutationConfig();

    await expect(
      mutationConfig.mutationFn({
        meetingId: 'meeting-4',
        file: new Blob(['audio']) as unknown as File,
        fileId: 'file-4',
        forUserId: 'user-4',
      }),
    ).rejects.toThrow('upload.errors.presigned');
  });
});
