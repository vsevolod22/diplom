import type { ParticipantRole } from '@/shared/constants/roles';
import type { ProjectMember } from './project-members';
import { resolveProjectMemberUserId, toComparableProjectMemberId } from './project-members';

interface ResolveIsProjectCreatorParams {
  creatorId?: unknown;
  currentMember?: ProjectMember | null;
  currentUserId: unknown;
}

export const findProjectMemberByUserId = (
  members: ProjectMember[],
  userId: unknown,
): ProjectMember | null => {
  const normalizedUserId = toComparableProjectMemberId(userId);
  if (!normalizedUserId) {
    return null;
  }

  return members.find((member) => resolveProjectMemberUserId(member) === normalizedUserId) ?? null;
};

const normalizeProjectRole = (role: string | null | undefined): ParticipantRole | null => {
  const normalizedRole = typeof role === 'string' ? role.trim() : null;
  return normalizedRole === 'admin' || normalizedRole === 'super_admin' || normalizedRole === 'user'
    ? normalizedRole
    : null;
};

const isElevatedProjectRole = (role: string | null | undefined): boolean =>
  normalizeProjectRole(role) === 'admin' || normalizeProjectRole(role) === 'super_admin';

export const resolveProjectMemberRole = (member: ProjectMember | null | undefined): ParticipantRole | null =>
  normalizeProjectRole(member?.role);

export const resolveHasElevatedProjectRole = (role: string | null | undefined): boolean =>
  isElevatedProjectRole(role);

export const resolveIsProjectCreator = ({
  creatorId,
  currentMember,
  currentUserId,
}: ResolveIsProjectCreatorParams): boolean => {
  const normalizedUserId = toComparableProjectMemberId(currentUserId);
  if (!normalizedUserId) {
    return false;
  }

  if (currentMember?.is_creator === true) {
    return true;
  }

  const normalizedCreatorId = toComparableProjectMemberId(creatorId);
  return Boolean(normalizedCreatorId && normalizedCreatorId === normalizedUserId);
};

interface ResolveIsProjectParticipantRemovalDisabledParams {
  canManageParticipants: boolean;
  creatorId?: unknown;
  currentUserId: unknown;
  participantId: unknown;
  participantIsInvited?: boolean;
}

export const resolveIsProjectParticipantRemovalDisabled = ({
  canManageParticipants,
  creatorId,
  currentUserId,
  participantId,
  participantIsInvited = false,
}: ResolveIsProjectParticipantRemovalDisabledParams): boolean => {
  if (!canManageParticipants) {
    return true;
  }

  if (participantIsInvited) {
    return true;
  }

  const normalizedParticipantId = toComparableProjectMemberId(participantId);
  if (!normalizedParticipantId) {
    return true;
  }

  const normalizedCreatorId = toComparableProjectMemberId(creatorId);
  if (normalizedCreatorId === normalizedParticipantId) {
    return true;
  }

  return toComparableProjectMemberId(currentUserId) === normalizedParticipantId;
};
