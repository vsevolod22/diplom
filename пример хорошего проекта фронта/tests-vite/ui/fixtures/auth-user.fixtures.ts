
import { UserPublicDTO } from '@/shared/api/kubb';
import {
  TEST_COMPANY_ADMIN_ID,
  TEST_COMPANY_ID,
} from '../company/fixtures/company.fixtures';

export const createAuthUser = (overrides: Partial<UserPublicDTO> = {}): UserPublicDTO => ({
  id: TEST_COMPANY_ADMIN_ID,
  email: 'admin@autobrief.test',
  role: 'admin',
  is_superuser: false,
  company_id: TEST_COMPANY_ID,
  full_name: 'Анна Администратор',
  image_url: null,
  spec: 'Руководитель',
  is_delete: false,
  lang: 'ru',
  is_meeting_notif: true,
  is_summary_notif: true,
  permissions: [],
  ...overrides,
});
