import type { PreparedParticipantSuggestion } from './utils/participants-toolbar';
import type { ParticipantSuggestion } from './types';

export type MaybePromise<T> = Promise<T> | T;

export interface ParticipantsToolbarProps {
  onSearch: (query: string) => MaybePromise<ParticipantSuggestion[]>;
  onAddParticipant: (suggestion: ParticipantSuggestion) => MaybePromise<void>;
  placeholder?: string;
  selectedParticipantIds?: string[];
}

export interface ParticipantsToolbarSuggestionsProps {
  isOpen: boolean;
  suggestions: PreparedParticipantSuggestion[];
  showEmptyState: boolean;
  emptyMessage: string;
  onSuggestionSelect: (suggestionId: string) => void;
}
