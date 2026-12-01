import {
  buildStableParticipantFallbackId,
  normalizeParticipantBoolean,
  normalizeParticipantIdentifier,
  normalizeParticipantString,
  sanitizeParticipantAvatar,
  type ParticipantSuggestion,
} from '@/features/participants';
import type { ProjectUserBaseDTO, ProjectUserDataDTO } from '@/shared/api/kubb/types';
import type { UserRole } from '@/shared/constants/roles';

export type ProjectMember = (ProjectUserBaseDTO | ProjectUserDataDTO) & {
  user_id?: string | number | null;
  userId?: string | number | null;
  is_creator?: boolean | null;
  isCreator?: boolean | null;
  is_invited?: boolean | null;
  isInvited?: boolean | null;
  uuid?: string | number | null;
  name?: string | null;
  avatar?: string | null;
  post?: string | null;
  position?: string | null;
  role?: UserRole | null;
  role_name?: string | null;
  access?: string | null;
};

const isProjectMember = (value: unknown): value is ProjectMember =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const toProjectMembers = (value: unknown): ProjectMember[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isProjectMember);
};

export const toTrimmedString = normalizeParticipantString;

export const toComparableProjectMemberId = (rawValue: unknown): string | null => {
  return normalizeParticipantIdentifier(rawValue);
};

export const ensureProjectMemberId = (rawValue: unknown, fallbackPrefix = 'project-member'): string => {
  const comparableId = toComparableProjectMemberId(rawValue);
  if (comparableId) {
    return comparableId;
  }

  return buildStableParticipantFallbackId([rawValue], fallbackPrefix);
};

export const resolveProjectMemberUserId = (member: ProjectMember | null | undefined): string | null =>
  toComparableProjectMemberId(member?.user_id ?? member?.id ?? member?.userId ?? member?.uuid);

export const resolveProjectMemberIsInvited = (member: ProjectMember | null | undefined): boolean =>
  normalizeParticipantBoolean(member?.is_invited ?? member?.isInvited) === true;

export const mapProjectMemberToSuggestion = (
  member: ProjectMember,
  fallbackName: string,
): ParticipantSuggestion => {
  const name =
    toTrimmedString(member.full_name) ??
    toTrimmedString(member.name) ??
    toTrimmedString(member.email) ??
    fallbackName;

  return {
    id: ensureProjectMemberId(member.id ?? member.user_id ?? member.uuid ?? member.email, 'suggestion'),
    name,
    email: toTrimmedString(member.email),
    avatar: sanitizeParticipantAvatar(member.image_url) ?? sanitizeParticipantAvatar(member.avatar),
  };
};

export const buildParticipantSuggestions = (rawMembers: unknown, fallbackName: string) => {
  const suggestionSourcesById = new Map<string, ProjectMember>();
  const suggestionPool = toProjectMembers(rawMembers).map((member) => {
    const suggestion = mapProjectMemberToSuggestion(member, fallbackName);
    suggestionSourcesById.set(suggestion.id, member);
    return suggestion;
  });

  return {
    suggestionPool,
    suggestionSourcesById,
  };
};
