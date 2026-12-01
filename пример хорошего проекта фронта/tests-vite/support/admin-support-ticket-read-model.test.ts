import { describe, expect, it } from 'vitest';
import {
  adminAppSupportDefaultFilters,
  type AdminAppSupportTicket,
} from '../../src/admin-app/features/support/model/form/schema';
import { filterAdminAppSupportTickets } from '../../src/admin-app/features/support/model/read-model/support-ticket-read-model';
import { resolveAdminSupportTicketRequesterEmails } from '../../src/admin-app/features/support/model/utils/support-ticket-contacts';

const createSupportTicket = (overrides: Partial<AdminAppSupportTicket> = {}): AdminAppSupportTicket => ({
  created_at: '2026-05-10T10:00:00.000Z',
  files: [],
  id: 42,
  owner_key: 'operations',
  posts: [],
  priority: 'medium',
  status: 'new',
  updated_at: '2026-05-11T12:00:00.000Z',
  company: 'АвтоБриф',
  description: 'Проверка email-полей',
  name: 'Письмо не дошло',
  position: 'Операционный менеджер',
  user_email: 'account@autobrief.test',
  user_name: 'Анна Менеджер',
  work_email_meta: 'work@autobrief.test',
  ...overrides,
});

describe('admin support requester contacts', () => {
  it('возвращает рабочую и аккаунтную почту раздельно', () => {
    const contacts = resolveAdminSupportTicketRequesterEmails(createSupportTicket());

    expect(contacts).toEqual({
      accountEmail: 'account@autobrief.test',
      primaryEmail: 'work@autobrief.test',
      secondaryEmail: 'account@autobrief.test',
      workEmail: 'work@autobrief.test',
    });
  });

  it('ищет обращения по обеим почтам', () => {
    const ticket = createSupportTicket();

    expect(
      filterAdminAppSupportTickets([ticket], {
        ...adminAppSupportDefaultFilters,
        query: 'account@autobrief.test',
      }),
    ).toHaveLength(1);

    expect(
      filterAdminAppSupportTickets([ticket], {
        ...adminAppSupportDefaultFilters,
        query: 'work@autobrief.test',
      }),
    ).toHaveLength(1);
  });
});
