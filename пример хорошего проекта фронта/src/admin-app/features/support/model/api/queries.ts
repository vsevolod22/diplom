import { useTicketListTicketsApiV1Ticket } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { adminAppSupportTicketSchema, type AdminAppSupportFilters } from '../form/schema';
import {
  buildAdminAppSupportFilterOptions,
  filterAdminAppSupportTickets,
} from '../read-model/support-ticket-read-model';
import { resolveAdminAppSupportErrorMessage } from '../utils/support-error';

const parseAdminAppSupportTickets = (tickets: unknown[]) =>
  tickets.map((ticket) => adminAppSupportTicketSchema.parse(ticket));

export const useAdminAppSupportFilterOptionsQuery = () => {
  const query = useTicketListTicketsApiV1Ticket({
    client: kubbAuthClientConfig,
    query: {
      select: (response) => buildAdminAppSupportFilterOptions(parseAdminAppSupportTickets(response.data)),
    },
  });

  return {
    ...query,
    errorMessage: query.isError ? resolveAdminAppSupportErrorMessage(query.error) : undefined,
    filterOptions: query.data ?? { companies: [] },
  };
};

export const useAdminAppSupportTicketsQuery = (filters: AdminAppSupportFilters) => {
  const query = useTicketListTicketsApiV1Ticket({
    client: kubbAuthClientConfig,
    query: {
      select: (response) => filterAdminAppSupportTickets(parseAdminAppSupportTickets(response.data), filters),
    },
  });

  return {
    ...query,
    errorMessage: query.isError ? resolveAdminAppSupportErrorMessage(query.error) : undefined,
    tickets: query.data ?? [],
  };
};
