import { useEffect, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAdminAppSupportFilterOptionsQuery, useAdminAppSupportTicketsQuery } from '../api/queries';
import { selectAdminAppSupportActions, selectAdminAppSupportFeatureState } from '../store/selectors';
import { useAdminAppSupportStore } from '../store/use-admin-app-support-store';

export const useAdminSupportWorkspace = () => {
  const { committedFilters, selectedTicketId, ticketIdPendingDeletion } = useAdminAppSupportStore(
    useShallow(selectAdminAppSupportFeatureState),
  );
  const actions = useAdminAppSupportStore(useShallow(selectAdminAppSupportActions));
  const filterOptionsQuery = useAdminAppSupportFilterOptionsQuery();
  const ticketsQuery = useAdminAppSupportTicketsQuery(committedFilters);
  const visibleTickets = ticketsQuery.tickets;

  const activeFiltersCount = [
    committedFilters.query,
    committedFilters.status !== 'all' ? committedFilters.status : null,
    committedFilters.company !== 'all' ? committedFilters.company : null,
    committedFilters.owner !== 'all' ? committedFilters.owner : null,
  ].filter(Boolean).length;

  const ticketIds = useMemo(() => visibleTickets.map((ticket) => ticket.id), [visibleTickets]);

  useEffect(() => {
    actions.syncSelectedTicketId(ticketIds);
  }, [actions, ticketIds]);

  const selectedTicket = useMemo(() => {
    return visibleTickets.find((ticket) => ticket.id === selectedTicketId) ?? null;
  }, [selectedTicketId, visibleTickets]);
  const ticketPendingDeletion = useMemo(() => {
    return visibleTickets.find((ticket) => ticket.id === ticketIdPendingDeletion) ?? null;
  }, [ticketIdPendingDeletion, visibleTickets]);

  return {
    actions,
    activeFiltersCount,
    committedFilters,
    filterOptionsQuery,
    selectedTicket,
    selectedTicketId,
    ticketPendingDeletion,
    ticketsQuery,
    visibleTickets,
  };
};
