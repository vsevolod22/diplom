import type { Participant, ParticipantSuggestion } from '@/features/participants';
import { extractPathParamFromQueryKey, isGetPathQueryKey } from '@/shared/api/query-key-utils';
import { normalizeSearchQuery } from '@/shared/utils/search';

type QueryCandidate = {
  queryKey?: unknown;
};

const isElevatedRole = (role: string | null | undefined): boolean =>
  role === 'admin' || role === 'super_admin';

export const normalizeMeetingParticipantSearchQuery = (query?: string | null) =>
  normalizeSearchQuery(query ?? '');

export const createMeetingParticipantsPredicate =
  (meetingId: string) =>
  (query: QueryCandidate): boolean => {
    if (!isGetPathQueryKey(query.queryKey as never, '/api/v1/meeting-user/{meeting_id}/')) {
      return false;
    }

    return extractPathParamFromQueryKey(query.queryKey as never, 'meeting_id') === meetingId;
  };

export const createMeetingQueriesPredicate =
  (meetingId: string) =>
  (query: QueryCandidate): boolean => {
    if (isGetPathQueryKey(query.queryKey as never, '/api/v1/meeting/')) {
      return true;
    }

    if (!isGetPathQueryKey(query.queryKey as never, '/api/v1/meeting/{meeting_id}/')) {
      return false;
    }

    return extractPathParamFromQueryKey(query.queryKey as never, 'meeting_id') === meetingId;
  };

interface ResolveMeetingGlobalElevatedAccessParams {
  meetingScopedHasElevatedAccess: boolean;
  meetingScopedIsCreator: boolean;
  meetingScopedRole: string | null;
  userRole: string | null;
}

export const resolveMeetingGlobalElevatedAccess = ({
  meetingScopedHasElevatedAccess,
  meetingScopedIsCreator,
  meetingScopedRole,
  userRole,
}: ResolveMeetingGlobalElevatedAccessParams): boolean =>
  meetingScopedHasElevatedAccess ||
  meetingScopedIsCreator ||
  isElevatedRole(meetingScopedRole) ||
  isElevatedRole(userRole);

interface ResolveCanManageMeetingParticipantsParams {
  currentMeetingParticipantRole: string | null;
  currentMeetingParticipantRoleKey: string | null;
  currentMeetingParticipantIsCreator: boolean;
  hasGlobalElevatedAccess: boolean;
}

export const resolveCanManageMeetingParticipants = ({
  currentMeetingParticipantRole,
  currentMeetingParticipantRoleKey,
  currentMeetingParticipantIsCreator,
  hasGlobalElevatedAccess,
}: ResolveCanManageMeetingParticipantsParams): boolean => {
  const resolvedRole = currentMeetingParticipantRole ?? currentMeetingParticipantRoleKey ?? null;
  return currentMeetingParticipantIsCreator || isElevatedRole(resolvedRole) || hasGlobalElevatedAccess;
};

export const hasMeetingParticipantWithId = (
  participants: readonly Participant[],
  participantId: string,
): boolean => participants.some((participant) => participant.id === participantId);

export const isMeetingParticipantRemovalDisabled = (
  participant: Participant,
  canManageParticipants: boolean,
): boolean => participant.isInvited !== true || !canManageParticipants;

export const tagMeetingParticipantsWithSource = (participants: readonly Participant[]): Participant[] =>
  participants.map((participant) => ({
    ...participant,
    source: participant.isInvited === true ? ('invited' as const) : ('project' as const),
  }));

interface BuildMeetingParticipantSearchSuggestionsParams {
  query: string;
  companyUsers: readonly unknown[];
  protectedProjectUserIds: ReadonlySet<string>;
  participants: readonly Participant[];
  mapCompanyUserToSuggestion: (candidate: unknown) => ParticipantSuggestion | null;
}

export const buildMeetingParticipantSearchSuggestions = ({
  query,
  companyUsers,
  protectedProjectUserIds,
  participants,
  mapCompanyUserToSuggestion,
}: BuildMeetingParticipantSearchSuggestionsParams): ParticipantSuggestion[] => {
  const normalizedQuery = normalizeMeetingParticipantSearchQuery(query);
  const availableSuggestions = companyUsers
    .map((user) => mapCompanyUserToSuggestion(user))
    .filter((suggestion): suggestion is ParticipantSuggestion => Boolean(suggestion))
    .filter((suggestion) => !protectedProjectUserIds.has(suggestion.id))
    .filter((suggestion) => !hasMeetingParticipantWithId(participants, suggestion.id));

  if (!normalizedQuery) {
    return availableSuggestions;
  }

  return availableSuggestions.filter((suggestion) => {
    const name = normalizeMeetingParticipantSearchQuery(suggestion.name);
    const email = normalizeMeetingParticipantSearchQuery(suggestion.email);
    return name.includes(normalizedQuery) || email.includes(normalizedQuery);
  });
};
