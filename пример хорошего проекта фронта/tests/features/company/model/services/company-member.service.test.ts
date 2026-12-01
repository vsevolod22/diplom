type MutationMock = {
  mutateAsync: jest.Mock<Promise<void>, [unknown]>;
  isPending: boolean;
};

jest.mock('react', () => ({
  useCallback: <T extends (...args: never[]) => unknown>(callback: T): T => callback,
  useMemo: <T>(factory: () => T): T => factory(),
}));

jest.mock('@/shared/constants/role', () => ({
  ROLE_LABELS: {
    super_admin: 'Super Admin',
    admin: 'Admin',
    user: 'User',
  },
}));

const usePostApiV1CompanyUserCompanyIdAddUsersMock = jest.fn<MutationMock, [unknown]>();
const usePatchApiV1CompanyUserCompanyIdUserIdMock = jest.fn<MutationMock, [unknown]>();
const useDeleteApiV1CompanyUserCompanyIdUserIdMock = jest.fn<MutationMock, [unknown]>();
const invalidateCompanyQueriesMock = jest.fn<Promise<void>, [string]>().mockResolvedValue();
const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1CompanyUserCompanyIdAddUsers: (...args: unknown[]) => usePostApiV1CompanyUserCompanyIdAddUsersMock(...args),
  usePatchApiV1CompanyUserCompanyIdUserId: (...args: unknown[]) => usePatchApiV1CompanyUserCompanyIdUserIdMock(...args),
  useDeleteApiV1CompanyUserCompanyIdUserId: (...args: unknown[]) => useDeleteApiV1CompanyUserCompanyIdUserIdMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/features/company/model/api/utils/invalidate-company-queries', () => ({
  invalidateCompanyQueries: (companyId: string): Promise<void> => invalidateCompanyQueriesMock(companyId),
}));

import { useCompanyMemberService } from '@/features/company/model/services/company-member.service';
import { ROLE_LABELS } from '@/shared/constants/role';

const createMutation = (isPending = false): MutationMock => ({
  mutateAsync: jest.fn<Promise<void>, [unknown]>().mockResolvedValue(),
  isPending,
});

type MutationConfig = {
  client: {
    client: unknown;
  };
};

describe('useCompanyMemberService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps add member payload and invalidates company queries', async () => {
    const addMutation = createMutation(true);
    const updateMutation = createMutation(false);
    const deleteMutation = createMutation(false);

    usePostApiV1CompanyUserCompanyIdAddUsersMock.mockReturnValue(addMutation);
    usePatchApiV1CompanyUserCompanyIdUserIdMock.mockReturnValue(updateMutation);
    useDeleteApiV1CompanyUserCompanyIdUserIdMock.mockReturnValue(deleteMutation);

    const service = useCompanyMemberService();

    expect(usePostApiV1CompanyUserCompanyIdAddUsersMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
    });

    await service.addMember({
      companyId: 'company-1',
      email: 'new.user@example.com',
      roleLabel: ROLE_LABELS.admin,
      spec: 'Product Manager',
    });

    expect(addMutation.mutateAsync).toHaveBeenCalledWith({
      company_id: 'company-1',
      data: {
        user_ids: ['new.user@example.com'],
        email: 'new.user@example.com',
        spec: 'Product Manager',
        role: 'admin',
      },
    });
    expect(invalidateCompanyQueriesMock).toHaveBeenCalledWith('company-1');
    expect(service.isAddingMember).toBe(true);
  });

  it('keeps update member payload and invalidates company queries', async () => {
    const addMutation = createMutation(false);
    const updateMutation = createMutation(true);
    const deleteMutation = createMutation(false);

    usePostApiV1CompanyUserCompanyIdAddUsersMock.mockReturnValue(addMutation);
    usePatchApiV1CompanyUserCompanyIdUserIdMock.mockReturnValue(updateMutation);
    useDeleteApiV1CompanyUserCompanyIdUserIdMock.mockReturnValue(deleteMutation);

    const service = useCompanyMemberService();

    expect(usePatchApiV1CompanyUserCompanyIdUserIdMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
    });

    await service.updateMember({
      companyId: 'company-2',
      memberId: 'member-10',
      values: {
        fullName: 'Jane Doe',
        corporateEmail: 'jane.doe@example.com',
        position: 'Engineering Lead',
        role: ROLE_LABELS.user,
      },
    });

    expect(updateMutation.mutateAsync).toHaveBeenCalledWith({
      company_id: 'company-2',
      user_id: 'member-10',
      data: {
        id: 'member-10',
        status: 'active',
        spec: 'Engineering Lead',
        role: 'user',
      },
    });
    expect(invalidateCompanyQueriesMock).toHaveBeenCalledWith('company-2');
    expect(service.isUpdatingMember).toBe(true);
  });

  it('keeps delete member payload and invalidates company queries', async () => {
    const addMutation = createMutation(false);
    const updateMutation = createMutation(false);
    const deleteMutation = createMutation(true);

    usePostApiV1CompanyUserCompanyIdAddUsersMock.mockReturnValue(addMutation);
    usePatchApiV1CompanyUserCompanyIdUserIdMock.mockReturnValue(updateMutation);
    useDeleteApiV1CompanyUserCompanyIdUserIdMock.mockReturnValue(deleteMutation);

    const service = useCompanyMemberService();

    expect(useDeleteApiV1CompanyUserCompanyIdUserIdMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
    });

    await service.deleteMember({
      companyId: 'company-3',
      memberId: 'member-11',
    });

    expect(deleteMutation.mutateAsync).toHaveBeenCalledWith({
      company_id: 'company-3',
      user_id: 'member-11',
    });
    expect(invalidateCompanyQueriesMock).toHaveBeenCalledWith('company-3');
    expect(service.isDeletingMember).toBe(true);
  });
});
