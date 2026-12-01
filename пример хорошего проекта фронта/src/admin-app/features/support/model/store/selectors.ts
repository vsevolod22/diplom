import type { AdminAppSupportStoreState } from './use-admin-app-support-store';

export const selectAdminAppSupportFeatureState = (state: AdminAppSupportStoreState) => ({
  committedFilters: state.committedFilters,
  selectedTicketId: state.selectedTicketId,
  ticketIdPendingDeletion: state.ticketIdPendingDeletion,
});

export const selectAdminAppSupportActions = (state: AdminAppSupportStoreState) => ({
  resetCommittedFilters: state.resetCommittedFilters,
  resetTicketFlow: state.resetTicketFlow,
  setCommittedFilters: state.setCommittedFilters,
  setSelectedTicketId: state.setSelectedTicketId,
  setTicketIdPendingDeletion: state.setTicketIdPendingDeletion,
  syncSelectedTicketId: state.syncSelectedTicketId,
});
