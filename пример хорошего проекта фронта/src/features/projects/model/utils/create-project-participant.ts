import type { Participant, ParticipantSuggestion } from '@/features/participants';
import type { UserRole } from '@/shared/constants/roles';
import type { ProjectMember } from './project-members';

export type CreateProjectParticipantSources = Map<string, ProjectMember>;
type ResolveRoleLabel = (roleKey: UserRole) => string;

export const mapSuggestionToParticipant = (
  suggestion: ParticipantSuggestion,
  suggestionSourcesById: CreateProjectParticipantSources,
  resolveRoleLabel: ResolveRoleLabel,
): Participant => {
  const sourceUser = suggestionSourcesById.get(suggestion.id);
  const position =
    typeof sourceUser?.spec === 'string' && sourceUser.spec.trim() ? sourceUser.spec : null;
  const roleKey = sourceUser?.role ?? null;
  const role = roleKey ? resolveRoleLabel(roleKey) : null;

  return {
    id: suggestion.id,
    name: suggestion.name,
    email: suggestion.email ?? null,
    avatar: suggestion.avatar ?? null,
    position,
    role,
    roleKey: roleKey ?? null,
  };
};

export const appendParticipantIfMissing = (
  participants: Participant[],
  participant: Participant,
): Participant[] => {
  if (participants.some((item) => item.id === participant.id)) {
    return participants;
  }

  return [...participants, participant];
};
