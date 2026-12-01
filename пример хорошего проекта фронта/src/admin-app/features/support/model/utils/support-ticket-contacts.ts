import type { AdminAppSupportTicket } from '../form/schema';

export interface AdminSupportTicketRequesterEmails {
  accountEmail: string | null;
  primaryEmail: string;
  secondaryEmail: string | null;
  workEmail: string | null;
}

const normalizeSupportTicketContactValue = (value: string | null | undefined) => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();

  return normalized.length > 0 ? normalized : null;
};

export const resolveAdminSupportTicketRequesterEmails = (
  ticket: Pick<AdminAppSupportTicket, 'user_email' | 'work_email_meta'>,
): AdminSupportTicketRequesterEmails => {
  const workEmail = normalizeSupportTicketContactValue(ticket.work_email_meta);
  const accountEmail = normalizeSupportTicketContactValue(ticket.user_email);
  const primaryEmail = workEmail ?? accountEmail ?? 'Не указана';
  const secondaryEmail = workEmail && accountEmail && workEmail !== accountEmail ? accountEmail : null;

  return {
    accountEmail,
    primaryEmail,
    secondaryEmail,
    workEmail,
  };
};

export const resolveAdminSupportTicketRequesterName = (
  ticket: Pick<AdminAppSupportTicket, 'user_email' | 'user_name'>,
) => ticket.user_name?.trim() || ticket.user_email?.trim() || 'Без имени';
