import type { AdminCompanyDetailsFlowState } from './use-admin-company-details-flow-store';

export const selectAdminCompanyPendingParticipantRemoval = (state: AdminCompanyDetailsFlowState) => ({
  pendingDeleteParticipant: state.pendingDeleteParticipant,
  pendingRemoveParticipantId: state.pendingRemoveParticipantId,
});

export const selectAdminCompanyParticipantRemovalActions = (state: AdminCompanyDetailsFlowState) => ({
  clearParticipantRemoval: state.clearParticipantRemoval,
  clearPendingRemoveParticipantId: state.clearPendingRemoveParticipantId,
  requestParticipantRemoval: state.requestParticipantRemoval,
  reset: state.reset,
});
