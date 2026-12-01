const useMutationMock = jest.fn();
const patchApiV1AuthUsersMeMock = jest.fn();
const invalidateQueriesMock = jest.fn();
const useProfileUserMock = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useMutation: (...args: unknown[]) => useMutationMock(...args),
}));

jest.mock('@/shared/api/kubb', () => ({
  patchApiV1AuthUsersMe: (...args: unknown[]) => patchApiV1AuthUsersMeMock(...args),
}));

jest.mock('@/shared/api/kubb-client-config', () => ({
  kubbAuthClientConfig: { client: 'mock-client-config' },
}));

jest.mock('@/shared/api/query-client', () => ({
  queryClient: {
    invalidateQueries: (...args: unknown[]) => invalidateQueriesMock(...args),
  },
}));

jest.mock('@/shared/hooks', () => ({
  useProfileUser: (...args: unknown[]) => useProfileUserMock(...args),
}));

import { createGetQueryKey } from '@/shared/api/query-key-utils';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import {
  buildUpdateUserPayload,
  useUpdateUser,
} from '@/pages/dashboard/settings/model/hooks/useUpdateUser';

type MutationConfig = {
  mutationFn: (values: { userName: string; userEmail: string }) => Promise<unknown>;
  onSuccess?: () => Promise<unknown> | unknown;
};

const createProfileUserState = () => ({
  userData: {
    email: 'current@example.com',
    is_delete: false,
    is_superuser: false,
    full_name: 'Current User',
    company_id: 'company-1',
    image_url: null,
    lang: 'ru',
    spec: 'Designer',
    is_meeting_notif: true,
    is_summary_notif: false,
    role: 'member',
    permissions: [],
    id: 'user-1',
  },
});

describe('useUpdateUser', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useProfileUserMock.mockReturnValue(createProfileUserState());
    patchApiV1AuthUsersMeMock.mockResolvedValue({ data: { ok: true } });
    useMutationMock.mockImplementation((config: MutationConfig) => ({
      mutateAsync: async (values: { userName: string; userEmail: string }) => {
        const result = await config.mutationFn(values);
        await config.onSuccess?.();
        return result;
      },
      isPending: false,
    }));
  });

  it('builds API payload from editable fields without spec', () => {
    const payload = buildUpdateUserPayload(createProfileUserState().userData, {
      userName: 'Updated User',
      userEmail: 'updated@example.com',
    });

    expect(payload).toEqual({
      full_name: 'Updated User',
      email: 'updated@example.com',
      lang: 'ru',
      company_id: 'company-1',
      is_meeting_notif: true,
      is_summary_notif: false,
    });
    expect(payload).not.toHaveProperty('spec');
  });

  it('updates profile via async mutation and invalidates current-user query after success', async () => {
    const { updateFieldAsync } = useUpdateUser();

    await updateFieldAsync({
      userName: 'Updated User',
      userEmail: 'updated@example.com',
    });

    expect(patchApiV1AuthUsersMeMock).toHaveBeenCalledWith(
      {
        data: {
          full_name: 'Updated User',
          email: 'updated@example.com',
          lang: 'ru',
          company_id: 'company-1',
          is_meeting_notif: true,
          is_summary_notif: false,
        },
      },
      kubbAuthClientConfig,
    );
    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: createGetQueryKey('/api/v1/auth/users/me/'),
    });
  });
});
