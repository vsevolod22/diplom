import type { Participant, ParticipantMember, ParticipantSuggestion } from '../types';
import {
  buildStableParticipantFallbackId,
  normalizeParticipantRoleKey,
  normalizeParticipantString,
  sanitizeParticipantAvatar,
} from './participant-normalizers';

type ParticipantFieldDefaults = {
  position: string | null;
  role: string | null;
  access: string | null;
};

interface BuildParticipantFromSuggestionOptions {
  candidate: ParticipantSuggestion;
  projectMemberById: ReadonlyMap<string, ParticipantMember>;
  externalSuggestionSources?: ReadonlyMap<string, ParticipantMember>;
}

const DEFAULT_ACCESS_FALLBACK = 'can-view';
const DEFAULT_PARTICIPANT_FIELDS: ParticipantFieldDefaults = {
  position: null,
  role: null,
  access: null,
};

const resolveMemberRoleKey = (member: ParticipantMember | null | undefined) => {
  if (member && 'is_creator' in member && member.is_creator === true) {
    return 'super_admin' as const;
  }

  return normalizeParticipantRoleKey(member?.role);
};

const resolveMemberName = (member: ParticipantMember | null | undefined): string | null => {
  return member?.full_name ?? member?.email ?? null;
};

const resolveMemberAvatar = (member: ParticipantMember | null | undefined): string | null => {
  return sanitizeParticipantAvatar(member?.image_url);
};

export const resolveMemberId = (member: ParticipantMember | null | undefined): string => {
  if (!member) {
    return buildStableParticipantFallbackId([]);
  }

  const idCandidates = [
    'user_id' in member ? member.user_id : undefined,
    member.id,
    member.email,
  ];

  for (const candidate of idCandidates) {
    const normalizedCandidate = normalizeParticipantString(candidate);
    if (normalizedCandidate) {
      return normalizedCandidate;
    }
  }

  return buildStableParticipantFallbackId([
    member.full_name,
    member.email,
    member.spec,
    member.role,
    member.image_url,
  ]);
};

export const mapProjectMemberToParticipant = (
  member: ParticipantMember | null | undefined,
  defaults: ParticipantFieldDefaults,
): Participant => {
  const roleKey = resolveMemberRoleKey(member);

  return {
    id: resolveMemberId(member),
    name: resolveMemberName(member),
    email: member?.email ?? null,
    avatar: resolveMemberAvatar(member),
    position: member?.spec ?? defaults.position,
    role: roleKey ?? member?.role ?? defaults.role,
    roleKey: roleKey ?? null,
    access: defaults.access ?? DEFAULT_ACCESS_FALLBACK,
  };
};

export const mapProjectMemberToSuggestion = (
  member: ParticipantMember | null | undefined,
): ParticipantSuggestion => {
  return {
    id: resolveMemberId(member),
    name: resolveMemberName(member),
    email: member?.email ?? null,
    avatar: resolveMemberAvatar(member),
  };
};

export const buildParticipantsFromMembers = (
  members: readonly ParticipantMember[] | null | undefined,
  defaults: ParticipantFieldDefaults = DEFAULT_PARTICIPANT_FIELDS,
): Participant[] => {
  const uniqueParticipants = new Map<string, Participant>();

  for (const member of Array.isArray(members) ? members : []) {
    const participant = mapProjectMemberToParticipant(member, defaults);
    if (!uniqueParticipants.has(participant.id)) {
      uniqueParticipants.set(participant.id, participant);
    }
  }

  return Array.from(uniqueParticipants.values());
};

export const buildSuggestionsFromMembers = (
  members: readonly ParticipantMember[] | null | undefined,
): ParticipantSuggestion[] => {
  const uniqueSuggestions = new Map<string, ParticipantSuggestion>();

  for (const member of Array.isArray(members) ? members : []) {
    const suggestion = mapProjectMemberToSuggestion(member);
    if (!uniqueSuggestions.has(suggestion.id)) {
      uniqueSuggestions.set(suggestion.id, suggestion);
    }
  }

  return Array.from(uniqueSuggestions.values());
};

export const buildProjectMemberById = (
  projectMembers: readonly ParticipantMember[],
): Map<string, ParticipantMember> => {
  const membersById = new Map<string, ParticipantMember>();

  for (const member of projectMembers) {
    membersById.set(resolveMemberId(member), member);
  }

  return membersById;
};

export const buildParticipantFromSuggestion = ({
  candidate,
  projectMemberById,
  externalSuggestionSources,
}: BuildParticipantFromSuggestionOptions): Participant => {
  const projectMember = projectMemberById.get(candidate.id);
  if (projectMember) {
    return mapProjectMemberToParticipant(projectMember, DEFAULT_PARTICIPANT_FIELDS);
  }

  const externalSource = externalSuggestionSources?.get(candidate.id);
  const externalRoleKey = resolveMemberRoleKey(externalSource);

  return {
    id: candidate.id,
    name: candidate.name,
    email: candidate.email ?? null,
    avatar: candidate.avatar ?? null,
    position: externalSource?.spec ?? null,
    role: externalRoleKey ?? externalSource?.role ?? null,
    roleKey: externalRoleKey ?? null,
    access: null,
  };
};
