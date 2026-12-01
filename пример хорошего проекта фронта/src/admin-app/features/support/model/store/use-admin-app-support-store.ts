import { create } from 'zustand';
import { adminAppSupportDefaultFilters, type AdminAppSupportFilters } from '../form/schema';

export interface AdminAppSupportStoreState {
  committedFilters: AdminAppSupportFilters;
  resetCommittedFilters: () => void;
  resetTicketFlow: () => void;
  selectedTicketId: number | null;
  setCommittedFilters: (filters: AdminAppSupportFilters) => void;
  setSelectedTicketId: (ticketId: number | null) => void;
  setTicketIdPendingDeletion: (ticketId: number | null) => void;
  syncSelectedTicketId: (ticketIds: number[]) => void;
  ticketIdPendingDeletion: number | null;
}

const initialTicketFlowState = {
  selectedTicketId: null,
  ticketIdPendingDeletion: null,
} satisfies Pick<AdminAppSupportStoreState, 'selectedTicketId' | 'ticketIdPendingDeletion'>;

export const useAdminAppSupportStore = create<AdminAppSupportStoreState>((set, get) => ({
  committedFilters: adminAppSupportDefaultFilters,
  ...initialTicketFlowState,
  setCommittedFilters: (committedFilters) => {
    set({ committedFilters });
  },
  resetCommittedFilters: () => {
    set({ committedFilters: adminAppSupportDefaultFilters });
  },
  setSelectedTicketId: (selectedTicketId) => {
    set({ selectedTicketId });
  },
  setTicketIdPendingDeletion: (ticketIdPendingDeletion) => {
    set({ ticketIdPendingDeletion });
  },
  syncSelectedTicketId: (ticketIds) => {
    const { selectedTicketId, ticketIdPendingDeletion } = get();

    const nextState: Partial<
      Pick<AdminAppSupportStoreState, 'selectedTicketId' | 'ticketIdPendingDeletion'>
    > = {};

    if (selectedTicketId && !ticketIds.includes(selectedTicketId)) {
      nextState.selectedTicketId = null;
    }

    if (ticketIdPendingDeletion && !ticketIds.includes(ticketIdPendingDeletion)) {
      nextState.ticketIdPendingDeletion = null;
    }

    if (Object.keys(nextState).length > 0) {
      set(nextState);
    }
  },
  resetTicketFlow: () => {
    set(initialTicketFlowState);
  },
}));
