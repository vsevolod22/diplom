const useMutationMock = jest.fn();
const postApiV1AuthUsersMeAvatarMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();
const setQueryDataMock = jest.fn();
const invalidateQueriesMock = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useMutation: (...args: unknown[]) => useMutationMock(...args),
}));

jest.mock('@/shared/api/kubb', () => ({
  postApiV1AuthUsersMeAvatar: (...args: unknown[]) => postApiV1AuthUsersMeAvatarMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/shared/api/query-client', () => ({
  queryClient: {
    setQueryData: (...args: unknown[]) => setQueryDataMock(...args),
    invalidateQueries: (...args: unknown[]) => invalidateQueriesMock(...args),
  },
}));

import { useUploadAvatar } from '@/pages/dashboard/settings/model/hooks/useUploadAvatar';
import { createGetQueryKey } from '@/shared/api/query-key-utils';
import type { User } from '@/shared/hooks/useProfileUser/useProfileUser';

type UploadMutationVariables = {
  file: Blob;
  file_type: string;
};

type UploadMutationCallbacks = {
  onSuccess?: (data: unknown) => void;
  onError?: (error: unknown) => void;
};

type UploadMutation = {
  mutate: jest.Mock<void, [UploadMutationVariables, UploadMutationCallbacks]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
};

const createUploadMutation = (overrides: Partial<UploadMutation> = {}): UploadMutation => ({
  mutate: jest.fn(),
  isPending: false,
  isSuccess: false,
  isError: false,
  ...overrides,
});

const createMockFile = (name: string, mimeType: string): File => {
  return new File(['avatar-binary'], name, { type: mimeType });
};

const createUser = (): User => ({
  email: 'user@example.com',
  is_delete: false,
  is_superuser: false,
  full_name: 'John Doe',
  company_id: 'company-1',
  image_url: 'https://cdn.example.com/avatar-old.png',
  lang: 'en',
  spec: 'Engineer',
  is_meeting_notif: true,
  is_summary_notif: true,
  role: 'admin',
  permissions: ['read'],
  id: 'user-1',
});

describe('useUploadAvatar', () => {
  const userQueryKey = createGetQueryKey('/api/v1/auth/users/me/');

  beforeEach(() => {
    jest.clearAllMocks();
    postApiV1AuthUsersMeAvatarMock.mockResolvedValue({ data: {} });
    useMutationMock.mockReturnValue(createUploadMutation());
  });

  it('sends typed multipart payload for supported image extension', () => {
    const mutation = createUploadMutation();
    useMutationMock.mockReturnValue(mutation);

    const api = useUploadAvatar();
    const file = createMockFile('avatar.jpeg', 'image/jpeg');

    api.upload(file);

    expect(useMutationMock).toHaveBeenCalledWith(expect.objectContaining({
      mutationFn: expect.any(Function),
    }));

    const [payload] = mutation.mutate.mock.calls[0];
    expect(payload).toEqual({
      file,
      file_type: 'jpeg',
    });
  });

  it('falls back to png file_type for unsupported extension', () => {
    const mutation = createUploadMutation();
    useMutationMock.mockReturnValue(mutation);

    const api = useUploadAvatar();
    const file = createMockFile('avatar.bmp', 'image/bmp');

    api.upload(file);

    const [payload] = mutation.mutate.mock.calls[0];
    expect(payload).toEqual({
      file,
      file_type: 'png',
    });
  });

  it('updates current-user cache, invalidates query and forwards callbacks after successful upload', () => {
    const mutation = createUploadMutation();
    useMutationMock.mockReturnValue(mutation);

    const api = useUploadAvatar();
    const file = createMockFile('avatar.png', 'image/png');
    const onSuccess = jest.fn();
    const onError = jest.fn();

    api.upload(file, { onSuccess, onError });

    const [, callbacks] = mutation.mutate.mock.calls[0];
    callbacks.onSuccess?.({ image_url: 'https://cdn.example.com/avatar-new.png' });

    expect(setQueryDataMock).toHaveBeenCalledTimes(1);
    expect(setQueryDataMock).toHaveBeenCalledWith(userQueryKey, expect.any(Function));

    const updater = setQueryDataMock.mock.calls[0][1] as (value: User | undefined) => User | undefined;
    const previousUser = createUser();
    expect(updater(previousUser)).toEqual({
      ...previousUser,
      image_url: 'https://cdn.example.com/avatar-new.png',
    });
    expect(updater(undefined)).toBeUndefined();

    expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: userQueryKey });
    expect(onSuccess).toHaveBeenCalledWith('https://cdn.example.com/avatar-new.png');

    const uploadError = new Error('upload failed');
    callbacks.onError?.(uploadError);
    expect(onError).toHaveBeenCalledWith(uploadError);
  });

  it('calls kubb avatar endpoint with auth request client from mutationFn', async () => {
    const mutation = createUploadMutation();
    let mutationFn: ((variables: UploadMutationVariables) => Promise<unknown>) | undefined;
    useMutationMock.mockImplementation((options: { mutationFn: (variables: UploadMutationVariables) => Promise<unknown> }) => {
      mutationFn = options.mutationFn;
      return mutation;
    });

    useUploadAvatar();

    const file = createMockFile('avatar.jpeg', 'image/jpeg');
    await mutationFn?.({ file, file_type: 'jpeg' });

    expect(postApiV1AuthUsersMeAvatarMock).toHaveBeenCalledWith(
      {
        data: {
          file,
          file_type: 'jpeg',
        },
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
  });
});
