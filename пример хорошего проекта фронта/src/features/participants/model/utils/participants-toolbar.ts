import type { ParticipantRoleKey, ParticipantSuggestion } from '../types';
import { buildParticipantDisplayMeta } from './participant-display';
import { filterParticipantSuggestions } from './participants';

interface FilterParticipantsToolbarSuggestionsOptions {
  suggestions: readonly ParticipantSuggestion[];
  query: string;
  selectedParticipantIds: readonly string[];
  currentUserId?: string | null;
}

interface ResolveParticipantsToolbarCandidateOptions {
  candidateId: string;
  filteredSuggestions: readonly ParticipantSuggestion[];
  allSuggestions: readonly ParticipantSuggestion[];
}

interface BuildPreparedParticipantsToolbarSuggestionsOptions {
  suggestions: readonly ParticipantSuggestion[];
  fallbackName: string;
}

interface ResolveParticipantsToolbarEmptyStateOptions {
  isOpen: boolean;
  isPrefetching: boolean;
  suggestionsLength: number;
}

export interface PreparedParticipantSuggestion {
  raw: ParticipantSuggestion;
  displayName: string;
  initials: string;
}

const isFilledString = (value: string | null | undefined): value is string => {
  return typeof value === 'string' && value.length > 0;
};

const buildExcludedParticipantIds = (
  selectedParticipantIds: readonly string[],
  currentUserId?: string | null,
): Set<string> => {
  return new Set([...selectedParticipantIds, currentUserId].filter(isFilledString));
};

export const filterParticipantsToolbarSuggestions = ({
  suggestions,
  query,
  selectedParticipantIds,
  currentUserId = null,
}: FilterParticipantsToolbarSuggestionsOptions): ParticipantSuggestion[] => {
  return filterParticipantSuggestions({
    suggestions,
    query,
    excludedIds: buildExcludedParticipantIds(selectedParticipantIds, currentUserId),
  });
};

export const resolveParticipantsToolbarCandidate = ({
  candidateId,
  filteredSuggestions,
  allSuggestions,
}: ResolveParticipantsToolbarCandidateOptions): ParticipantSuggestion | undefined => {
  return (
    filteredSuggestions.find((item) => item.id === candidateId) ??
    allSuggestions.find((item) => item.id === candidateId)
  );
};

export const buildPreparedParticipantsToolbarSuggestions = ({
  suggestions,
  fallbackName,
}: BuildPreparedParticipantsToolbarSuggestionsOptions): PreparedParticipantSuggestion[] => {
  return suggestions.map((suggestion) => {
    const display = buildParticipantDisplayMeta({
      source: suggestion,
      fallbackName,
    });

    return {
      raw: suggestion,
      displayName: display.displayName,
      initials: display.initials,
    };
  });
};

export const shouldShowParticipantsToolbarEmptyState = ({
  isOpen,
  isPrefetching,
  suggestionsLength,
}: ResolveParticipantsToolbarEmptyStateOptions): boolean => {
  return isOpen && !isPrefetching && suggestionsLength === 0;
};
