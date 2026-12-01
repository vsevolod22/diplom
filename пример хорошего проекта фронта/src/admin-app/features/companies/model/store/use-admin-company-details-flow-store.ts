import { create } from 'zustand';

interface PendingDeleteParticipant {
  displayName: string;
  participantId: string;
}

export interface AdminCompanyDetailsFlowState {
  pendingDeleteParticipant: PendingDeleteParticipant | null;
  pendingRemoveParticipantId: string | null;
  requestParticipantRemoval: (payload: PendingDeleteParticipant) => void;
  clearParticipantRemoval: () => void;
  clearPendingRemoveParticipantId: () => void;
  reset: () => void;
}

const initialState: Pick<
  AdminCompanyDetailsFlowState,
  'pendingDeleteParticipant' | 'pendingRemoveParticipantId'
> = {
  pendingDeleteParticipant: null,
  pendingRemoveParticipantId: null,
};

export const useAdminCompanyDetailsFlowStore = create<AdminCompanyDetailsFlowState>((set) => ({
  ...initialState,
  requestParticipantRemoval: (pendingDeleteParticipant) => {
    set({
      pendingDeleteParticipant,
      pendingRemoveParticipantId: pendingDeleteParticipant.participantId,
    });
  },
  clearParticipantRemoval: () => {
    set({ pendingDeleteParticipant: null });
  },
  clearPendingRemoveParticipantId: () => {
    set({ pendingRemoveParticipantId: null });
  },
  reset: () => {
    set(initialState);
  },
}));
