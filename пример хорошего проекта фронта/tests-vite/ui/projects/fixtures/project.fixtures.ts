import type { ProjectDTO, ProjectStatus, ProjectUserBaseDTO } from '../../../../src/shared/api/kubb/types';
import {
  TEST_COMPANY_ADMIN_ID,
  TEST_COMPANY_ID,
  TEST_COMPANY_MEMBER_ID,
  TEST_COMPANY_MEMBER_THREE_ID,
  TEST_COMPANY_MEMBER_TWO_ID,
} from '../../company/fixtures/company.fixtures';

export const TEST_PROJECT_ACTIVE_ID = '77777777-7777-4777-8777-777777777777';
export const TEST_PROJECT_FROZEN_ID = '88888888-8888-4888-8888-888888888888';
export const TEST_PROJECT_ARCHIVE_ID = '99999999-9999-4999-8999-999999999999';

export const createProjectMember = (overrides: Partial<ProjectUserBaseDTO> = {}): ProjectUserBaseDTO => ({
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
  is_invited: false,
  ...overrides,
});

export const createProjectDto = (
  overrides: Partial<ProjectDTO> & {
    status?: ProjectStatus;
    members?: ProjectUserBaseDTO[];
  } = {},
): ProjectDTO => ({
  id: TEST_PROJECT_ACTIVE_ID,
  title: 'Alpha Project',
  desc: 'Основной действующий проект',
  company_id: TEST_COMPANY_ID,
  creator_id: TEST_COMPANY_ADMIN_ID,
  status: 'active',
  created_at: '2026-04-01T10:00:00.000Z',
  is_delete: false,
  members: overrides.members ?? [
    createProjectMember({
      id: TEST_COMPANY_ADMIN_ID,
      email: 'admin@autobrief.test',
      full_name: 'Анна Администратор',
      role: 'admin',
      spec: 'Руководитель',
    }),
    createProjectMember(),
    createProjectMember({
      id: TEST_COMPANY_MEMBER_TWO_ID,
      email: 'member.two@autobrief.test',
      full_name: 'Илья Разработчик',
      spec: 'Разработчик',
    }),
  ],
  ...overrides,
});

export const createProjectsFixture = (): ProjectDTO[] => [
  createProjectDto(),
  createProjectDto({
    id: TEST_PROJECT_FROZEN_ID,
    title: 'Beta Freeze',
    desc: 'Замороженный проект',
    status: 'frozen',
    created_at: '2026-03-15T10:00:00.000Z',
    members: [
      createProjectMember({
        id: TEST_COMPANY_MEMBER_TWO_ID,
        email: 'member.two@autobrief.test',
        full_name: 'Илья Разработчик',
        spec: 'Разработчик',
      }),
      createProjectMember({
        id: TEST_COMPANY_MEMBER_THREE_ID,
        email: 'new.member@autobrief.test',
        full_name: 'Новый Сотрудник',
        spec: 'Дизайнер',
      }),
    ],
  }),
  createProjectDto({
    id: TEST_PROJECT_ARCHIVE_ID,
    title: 'Gamma Archive',
    desc: 'Архивный проект',
    status: 'archive',
    created_at: '2026-02-10T10:00:00.000Z',
  }),
];
