import {
  findCompanyMemberById,
  isSelfCompanyMemberInvite,
  resolveCompanyMembersAccess,
} from '@/features/company/model/modules/company-page/company-page-members';
import type { CompanyMember } from '@/features/company/model/types/company';

const members: CompanyMember[] = [
  {
    id: 'member-1',
    name: 'Member One',
    email: 'member.one@example.com',
    position: 'Engineer',
    role: 'Admin',
  },
  {
    id: 'member-2',
    name: 'Member Two',
    email: 'member.two@example.com',
    position: 'Analyst',
    role: 'User',
  },
];

describe('company-page-members helpers', () => {
  it('finds member by id and returns undefined for missing id', () => {
    expect(findCompanyMemberById(members, 'member-1')?.email).toBe('member.one@example.com');
    expect(findCompanyMemberById(members, 'missing-id')).toBeUndefined();
    expect(findCompanyMemberById(members, null)).toBeUndefined();
  });

  it('resolves effective role with member role priority over current user role', () => {
    expect(
      resolveCompanyMembersAccess({
        user: {
          id: 'member-1',
          role: 'user',
        },
        members,
      }),
    ).toEqual({
      effectiveRole: 'admin',
      canManageMembers: true,
    });

    expect(
      resolveCompanyMembersAccess({
        user: {
          id: 'member-2',
          role: 'admin',
        },
        members,
      }),
    ).toEqual({
      effectiveRole: 'user',
      canManageMembers: false,
    });
  });

  it('detects self-invite by normalized email values', () => {
    expect(
      isSelfCompanyMemberInvite({
        email: 'Member.One@example.com ',
        currentUserEmail: ' member.one@EXAMPLE.com',
      }),
    ).toBe(true);

    expect(
      isSelfCompanyMemberInvite({
        email: 'other@example.com',
        currentUserEmail: 'member.one@example.com',
      }),
    ).toBe(false);
  });
});
