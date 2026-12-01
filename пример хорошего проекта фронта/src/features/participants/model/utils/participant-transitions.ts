import type { Participant, ParticipantMember, ParticipantSuggestion } from '../types';
import { buildParticipantFromSuggestion, buildParticipantsFromMembers } from './participant-members';
import { normalizeParticipantString } from './participant-normalizers';

interface ResolveParticipantsProjectSyncOptions {
  selectedProjectId: string | null;
  projectMembers: readonly ParticipantMember[];
  hasManualChanges: boolean;
  participants: readonly Participant[];
}

interface AddParticipantToListOptions {
  participants: readonly Participant[];
  candidate: ParticipantSuggestion;
  projectMemberById: ReadonlyMap<string, ParticipantMember>;
  externalSuggestionSources?: ReadonlyMap<string, ParticipantMember>;
}

interface RemoveParticipantFromListOptions {
  participants: readonly Participant[];
  participantId: string;
}

interface MergeParticipantSuggestionsOptions {
  primary: readonly ParticipantSuggestion[];
  secondary?: readonly ParticipantSuggestion[];
}

interface FilterParticipantSuggestionsOptions {
  suggestions: readonly ParticipantSuggestion[];
  query: string;
  excludedIds?: ReadonlySet<string>;
}

interface ParticipantTransitionResult {
  nextParticipants: Participant[];
  changed: boolean;
}

export const areParticipantsEqual = (left: readonly Participant[], right: readonly Participant[]): boolean => {
  if (left.length !== right.length) {
    return false;
  }

  for (let index = 0; index < left.length; index += 1) {
    const leftParticipant = left[index];
    const rightParticipant = right[index];

    if (
      leftParticipant.id !== rightParticipant.id ||
      leftParticipant.name !== rightParticipant.name ||
      leftParticipant.email !== rightParticipant.email ||
      leftParticipant.avatar !== rightParticipant.avatar ||
      leftParticipant.position !== rightParticipant.position ||
      leftParticipant.role !== rightParticipant.role ||
      leftParticipant.access !== rightParticipant.access
    ) {
      return false;
    }
  }

  return true;
};

export const mergeParticipantSuggestions = ({
  primary,
  secondary,
}: MergeParticipantSuggestionsOptions): ParticipantSuggestion[] => {
  const uniqueSuggestions = new Map<string, ParticipantSuggestion>();

  for (const suggestion of primary) {
    uniqueSuggestions.set(suggestion.id, suggestion);
  }

  for (const suggestion of secondary ?? []) {
    if (!uniqueSuggestions.has(suggestion.id)) {
      uniqueSuggestions.set(suggestion.id, suggestion);
    }
  }

  return Array.from(uniqueSuggestions.values());
};

export const filterParticipantSuggestions = ({
  suggestions,
  query,
  excludedIds,
}: FilterParticipantSuggestionsOptions): ParticipantSuggestion[] => {
  const normalizedQuery = normalizeParticipantString(query)?.toLowerCase() ?? '';

  return suggestions.filter((candidate) => {
    if (excludedIds?.has(candidate.id)) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const searchableFields = [candidate.name, candidate.email]
      .map((field) => normalizeParticipantString(field)?.toLowerCase() ?? null)
      .filter((field): field is string => field !== null);

    return searchableFields.some((field) => field.includes(normalizedQuery));
  });
};

export const buildParticipantIdSet = (participants: readonly Participant[]): Set<string> => {
  return new Set(participants.map((participant) => participant.id));
};

export const resolveParticipantsProjectSync = ({
  selectedProjectId,
  projectMembers,
  hasManualChanges,
  participants,
}: ResolveParticipantsProjectSyncOptions): Participant[] | null => {
  if (!selectedProjectId || projectMembers.length === 0 || hasManualChanges) {
    return null;
  }

  const nextParticipants = buildParticipantsFromMembers(projectMembers);
  return areParticipantsEqual(participants, nextParticipants) ? null : nextParticipants;
};

export const addParticipantToList = ({
  participants,
  candidate,
  projectMemberById,
  externalSuggestionSources,
}: AddParticipantToListOptions): ParticipantTransitionResult => {
  if (participants.some((item) => item.id === candidate.id)) {
    return {
      nextParticipants: [...participants],
      changed: false,
    };
  }

  return {
    nextParticipants: [
      ...participants,
      buildParticipantFromSuggestion({
        candidate,
        projectMemberById,
        externalSuggestionSources,
      }),
    ],
    changed: true,
  };
};

export const removeParticipantFromList = ({
  participants,
  participantId,
}: RemoveParticipantFromListOptions): ParticipantTransitionResult => {
  const nextParticipants = participants.filter((participant) => participant.id !== participantId);

  return {
    nextParticipants,
    changed: nextParticipants.length !== participants.length,
  };
};
