const postApiV1CompanyUserCompanyIdAddUsersMock = jest.fn();

jest.mock('@/shared/api/kubb', () => ({
  postApiV1CompanyUserCompanyIdAddUsers: (...args: unknown[]) =>
    postApiV1CompanyUserCompanyIdAddUsersMock(...args),
}));

jest.mock('@/shared/api/kubb-client-config', () => ({
  kubbAuthClientConfig: {
    client: {
      scope: 'auth-client',
    },
  },
}));

import { submitAdminCompanyParticipantOnboarding } from '@/features/admin/companies/detail/api';

describe('admin company participant onboarding boundary owner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns invitation outcomes without duplicating participant state in a store', async () => {
    postApiV1CompanyUserCompanyIdAddUsersMock
      .mockResolvedValueOnce({ data: {} })
      .mockRejectedValueOnce({ detail: 'SMTP delivery failed' });

    const activity = await submitAdminCompanyParticipantOnboarding({
      companyId: 'company-1',
      existingParticipants: [
        {
          canManageMembership: true,
          createdAt: null,
          displayName: 'Existing member',
          email: 'existing@example.com',
          id: 'member-existing',
          membershipId: 'member-existing',
          role: 'admin',
          source: 'strong-company-user',
          spec: 'Support lead',
          status: 'active',
          userId: 'user-existing',
        },
      ],
      invitations: [
        {
          email: 'new.user@example.com',
          role: 'user',
          spec: 'Ops',
        },
        {
          email: 'existing@example.com',
          role: 'admin',
          spec: '',
        },
        {
          email: 'new.user@example.com',
          role: 'admin',
          spec: '',
        },
        {
          email: 'failing.user@example.com',
          role: 'user',
          spec: '',
        },
      ],
    });

    expect(postApiV1CompanyUserCompanyIdAddUsersMock).toHaveBeenCalledTimes(2);
    expect(postApiV1CompanyUserCompanyIdAddUsersMock).toHaveBeenNthCalledWith(
      1,
      {
        company_id: 'company-1',
        data: {
          user_ids: ['new.user@example.com'],
          email: 'new.user@example.com',
          role: 'user',
          spec: 'Ops',
        },
      },
      {
        client: {
          scope: 'auth-client',
        },
      },
    );
    expect(activity.summary).toEqual({
      conflicts: 2,
      deliveryErrors: 1,
      invited: 1,
      total: 4,
    });
    expect(activity.rows.map((row) => row.outcome)).toEqual([
      'invited',
      'already-member',
      'duplicate-import',
      'delivery-error',
    ]);
  });
});
