import type {
  CompanyDTO,
  CompanyUserDTO,
  UserPublicDTO,
  UsersPublicDTO,
} from '../../../../src/shared/api/kubb/types';
import type { UserRole } from '../../../../src/shared/constants/roles';

export const TEST_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
export const TEST_COMPANY_ADMIN_ID = '22222222-2222-4222-8222-222222222222';
export const TEST_COMPANY_MEMBER_ID = '33333333-3333-4333-8333-333333333333';
export const TEST_COMPANY_MEMBER_TWO_ID = '44444444-4444-4444-8444-444444444444';
export const TEST_COMPANY_MEMBER_THREE_ID = '55555555-5555-4555-8555-555555555555';
export const TEST_COMPANY_MEMBERSHIP_ID = '66666666-6666-4666-8666-666666666666';

export interface CompanyMemberTransport {
  id: string;
  company_id: string;
  full_name: string;
  email: string;
  spec: string;
  role: UserRole;
  image_url?: string | null;
  [key: string]: unknown;
}

export const createUserPublicDto = (
  overrides: Partial<UserPublicDTO> = {},
): UserPublicDTO => ({
  id: TEST_COMPANY_MEMBER_ID,
  email: 'member.one@autobrief.test',
  is_delete: false,
  is_superuser: false,
  full_name: 'Мария Участник',
  company_id: TEST_COMPANY_ID,
  image_url: null,
  spec: 'Аналитик',
  lang: 'ru',
  is_meeting_notif: true,
  is_summary_notif: true,
  role: 'user',
  permissions: [],
  ...overrides,
});

export const createUsersPublicDto = (users: UserPublicDTO[]): UsersPublicDTO => ({
  data: users,
  count: users.length,
});

export const createCompanyMemberTransport = (
  overrides: Partial<CompanyMemberTransport> = {},
): CompanyMemberTransport => ({
  id: TEST_COMPANY_MEMBER_ID,
  company_id: TEST_COMPANY_ID,
  full_name: 'Мария Участник',
  email: 'member.one@autobrief.test',
  spec: 'Аналитик',
  role: 'user',
  image_url: null,
  ...overrides,
});

export const createCompanyDto = (
  overrides: Partial<CompanyDTO> & {
    members?: CompanyMemberTransport[];
  } = {},
): CompanyDTO => {
  const { members, image_url, ...companyOverrides } = overrides;

  return {
    id: TEST_COMPANY_ID,
    title: 'АвтоБриф',
    desc: 'Команда платформы и внутренних инструментов',
    is_delete: false,
    created_at: '2026-03-24T10:00:00.000Z',
    creator_id: TEST_COMPANY_ADMIN_ID,
    image_url: image_url ?? null,
    members: (members ?? [
      createCompanyMemberTransport({
        id: TEST_COMPANY_ADMIN_ID,
        email: 'admin@autobrief.test',
        full_name: 'Анна Администратор',
        spec: 'Руководитель',
        role: 'admin',
      }),
      createCompanyMemberTransport(),
      createCompanyMemberTransport({
        id: TEST_COMPANY_MEMBER_TWO_ID,
        email: 'member.two@autobrief.test',
        full_name: 'Илья Разработчик',
        spec: 'Разработчик',
      }),
    ]) as unknown as CompanyDTO['members'],
    ...companyOverrides,
  };
};

export const createCompanyUserDto = (
  overrides: Partial<CompanyUserDTO> = {},
): CompanyUserDTO => ({
  id: TEST_COMPANY_MEMBERSHIP_ID,
  company_id: TEST_COMPANY_ID,
  user_id: TEST_COMPANY_MEMBER_ID,
  creator_id: TEST_COMPANY_ADMIN_ID,
  spec: 'Аналитик',
  created_at: '2026-03-24T10:00:00.000Z',
  updated_at: '2026-03-24T10:00:00.000Z',
  role: 'user',
  ...overrides,
});
