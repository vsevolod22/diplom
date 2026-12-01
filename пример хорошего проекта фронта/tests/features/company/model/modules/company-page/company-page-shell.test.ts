import { buildCompanyPageShellProps } from '@/features/company/model/modules/company-page/company-page-shell';
import type { Company } from '@/features/company/model/types/company';
import type { CompanyPageRoleCard, CompanyPageUserCard } from '@/features/company/model/types/company-page';

const users: CompanyPageUserCard[] = [
  {
    id: 'member-1',
    name: 'Member One',
    email: 'member.one@example.com',
    position: 'Engineer',
    role: 'Admin',
  },
];

const roles: CompanyPageRoleCard[] = [
  {
    id: 'role-admin',
    title: 'Admin',
    permissions: [],
  },
];

const company: Company = {
  id: 'company-1',
  name: 'Acme',
  description: 'Company description',
  status: 'active',
  createdAt: null,
  members: [],
  membersCount: 7,
};

const buildBaseParams = () => ({
  companyId: 'company-1',
  company,
  memberCountLabel: '7 members',
  users,
  roles,
  activeTab: 'users' as const,
  isUserLoading: false,
  isCompanyLoading: false,
  isCompanyError: false,
  canManageMembers: true,
  onTabChange: jest.fn(),
  onAddMember: jest.fn(),
  errorMessage: undefined,
  onRetry: jest.fn(),
  fallbackCompanyName: 'Fallback Company',
  fallbackCompanyDescription: 'Fallback Description',
  noCompanyAssignedMessage: 'No company assigned',
  companyLoadFailedMessage: 'Company load failed',
});

describe('company-page-shell helpers', () => {
  it('returns loading state while user or company query is loading', () => {
    const loadingByUser = buildCompanyPageShellProps({
      ...buildBaseParams(),
      isUserLoading: true,
    });

    const loadingByCompany = buildCompanyPageShellProps({
      ...buildBaseParams(),
      isCompanyLoading: true,
    });

    expect(loadingByUser).toEqual({ state: 'loading' });
    expect(loadingByCompany).toEqual({ state: 'loading' });
  });

  it('returns no-company error before data loading starts', () => {
    const shell = buildCompanyPageShellProps({
      ...buildBaseParams(),
      companyId: null,
      isUserLoading: false,
    });

    expect(shell).toEqual({
      state: 'error',
      message: 'No company assigned',
    });
  });

  it('returns error with retry callback when company query fails', () => {
    const onRetry = jest.fn();

    const shell = buildCompanyPageShellProps({
      ...buildBaseParams(),
      isCompanyError: true,
      errorMessage: 'Explicit company error',
      onRetry,
    });

    expect(shell.state).toBe('error');

    if (shell.state !== 'error') {
      throw new Error('Expected error shell state');
    }

    expect(shell.message).toBe('Explicit company error');
    expect(shell.onRetry).toBe(onRetry);
  });

  it('builds ready state and guards add-member action by access flag', () => {
    const readyWithAccess = buildCompanyPageShellProps({
      ...buildBaseParams(),
      canManageMembers: true,
    });

    const readyWithoutAccess = buildCompanyPageShellProps({
      ...buildBaseParams(),
      canManageMembers: false,
    });

    expect(readyWithAccess.state).toBe('ready');
    if (readyWithAccess.state !== 'ready') {
      throw new Error('Expected ready shell state with access');
    }

    expect(readyWithAccess.companyName).toBe('Acme');
    expect(readyWithAccess.memberCountLabel).toBe('7 members');
    expect(readyWithAccess.onAddMember).toBeDefined();

    expect(readyWithoutAccess.state).toBe('ready');
    if (readyWithoutAccess.state !== 'ready') {
      throw new Error('Expected ready shell state without access');
    }

    expect(readyWithoutAccess.onAddMember).toBeUndefined();
  });
});
