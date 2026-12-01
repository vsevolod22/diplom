import {
  adminAppSupportFilterOptionsSchema,
  type AdminAppSupportFilterOptions,
  type AdminAppSupportFilters,
  type AdminAppSupportTicket,
} from '../form/schema';
import {
  resolveAdminSupportTicketRequesterEmails,
  resolveAdminSupportTicketRequesterName,
} from '../utils/support-ticket-contacts';

const normalizeSearchValue = (value: string) => value.trim().toLowerCase();
const resolveTicketCompany = (ticket: AdminAppSupportTicket) => ticket.company?.trim() || 'Нет данных';
const resolveTicketCompanyLabel = (ticket: AdminAppSupportTicket) => resolveTicketCompany(ticket);
const resolveTicketDescription = (ticket: AdminAppSupportTicket) =>
  ticket.description?.trim() || ticket.body?.trim() || '';

export const filterAdminAppSupportTickets = (
  tickets: AdminAppSupportTicket[],
  filters: AdminAppSupportFilters,
): AdminAppSupportTicket[] => {
  const normalizedQuery = normalizeSearchValue(filters.query);

  return tickets
    .filter((ticket) => {
      if (filters.status !== 'all' && ticket.status !== filters.status) {
        return false;
      }

      if (filters.company !== 'all' && resolveTicketCompany(ticket) !== filters.company) {
        return false;
      }

      if (filters.owner !== 'all') {
        if (filters.owner === 'unassigned') {
          if (ticket.owner_key !== null) {
            return false;
          }
        } else if (ticket.owner_key !== filters.owner) {
          return false;
        }
      }

      if (!normalizedQuery) {
        return true;
      }

      const requesterEmails = resolveAdminSupportTicketRequesterEmails(ticket);

      return [
        ticket.name ?? '',
        resolveTicketDescription(ticket),
        resolveTicketCompanyLabel(ticket),
        resolveAdminSupportTicketRequesterName(ticket),
        requesterEmails.primaryEmail,
        requesterEmails.secondaryEmail ?? '',
      ].some((value) => normalizeSearchValue(value).includes(normalizedQuery));
    })
    .sort((left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime());
};

export const buildAdminAppSupportFilterOptions = (
  tickets: AdminAppSupportTicket[],
): AdminAppSupportFilterOptions => {
  const companies = [
    ...new Map(
      tickets.map((ticket) => [resolveTicketCompany(ticket), resolveTicketCompanyLabel(ticket)]),
    ).entries(),
  ]
    .map(([value, label]) => ({
      count: tickets.filter((ticket) => resolveTicketCompany(ticket) === value).length,
      label,
      value,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));

  return adminAppSupportFilterOptionsSchema.parse({ companies });
};
