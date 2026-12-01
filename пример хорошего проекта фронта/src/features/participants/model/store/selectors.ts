import type { ParticipantsManagerProps } from '../ui-types';
import type { ParticipantSuggestion } from '../types';

type ParticipantsManagerToolbarConfig = Extract<
  ParticipantsManagerProps['toolbar'],
  { kind: 'visible' }
>;

export const selectParticipantsCurrentUserId = (state: {
  ui: { currentUserId: string | null };
}): string | null => state.ui.currentUserId;

export const selectParticipantsIsAdding = (state: {
  ui: { isAddingParticipant: boolean };
}): boolean => state.ui.isAddingParticipant;

export const selectParticipantsIsToolbarLoading = (state: {
  ui: { isToolbarLoading: boolean };
}): boolean => state.ui.isToolbarLoading;

export const selectParticipantsToolbarQuery = (state: {
  toolbar: { query: string };
}): string => state.toolbar.query;

export const selectParticipantsToolbarIsOpen = (state: {
  toolbar: { isOpen: boolean };
}): boolean => state.toolbar.isOpen;

export const selectParticipantsToolbarIsPrefetching = (state: {
  toolbar: { isPrefetching: boolean };
}): boolean => state.toolbar.isPrefetching;

export const selectParticipantsToolbarHasPrefetchError = (state: {
  toolbar: { hasPrefetchError: boolean };
}): boolean => state.toolbar.hasPrefetchError;

export const isParticipantsToolbarVisible = (
  toolbar: ParticipantsManagerProps['toolbar'],
): toolbar is ParticipantsManagerToolbarConfig => {
  return toolbar.kind === 'visible';
};

export const isParticipantsRemovalEnabled = (
  removal: ParticipantsManagerProps['removal'],
): removal is Extract<ParticipantsManagerProps['removal'], { kind: 'enabled' }> => {
  return removal?.kind === 'enabled';
};

export const filterAlreadySelectedSuggestions = (
  suggestions: ParticipantSuggestion[],
  selectedParticipantIds: readonly string[],
): ParticipantSuggestion[] => {
  const selectedIds = new Set(selectedParticipantIds);
  return suggestions.filter((suggestion) => !selectedIds.has(suggestion.id));
};
