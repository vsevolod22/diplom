import type { Participant } from '@/features/participants';
import type { UserRole } from '@/shared/constants/roles';
import {
  ensureProjectMemberId,
  resolveProjectMemberIsInvited,
  type ProjectMember,
} from './project-members';

type ResolveRoleLabel = (roleKey: UserRole) => string;

export const mapProjectMembersToParticipants = (
  projectMembers: ProjectMember[],
  fallbackName: string,
  resolveRoleLabel: ResolveRoleLabel,
  invitedRoleLabel: string,
): Participant[] =>
  projectMembers.map((member) => {
    const position =
      typeof member.post === 'string' && member.post.trim()
        ? member.post
        : typeof member.spec === 'string' && member.spec.trim()
          ? member.spec
          : null;
    const isCreator = member.is_creator === true;
    const isInvited = resolveProjectMemberIsInvited(member);
    const roleKey = isCreator ? 'super_admin' : (member.role ?? null);
    const role = isInvited
      ? invitedRoleLabel
      : isCreator
        ? 'super_admin'
        : member.role
          ? resolveRoleLabel(member.role)
          : null;

    return {
      id: ensureProjectMemberId(member.user_id ?? member.id, 'participant'),
      name: member.name ?? member.full_name ?? member.email ?? fallbackName,
      email: member.email ?? null,
      avatar: member.avatar ?? member.image_url ?? null,
      position,
      role,
      roleKey: roleKey ?? null,
      isInvited,
      access: member.access ?? null,
    };
  });

export const resolvePendingDeleteDisplayName = (
  pendingDelete: { displayName: string } | null,
  lastPendingDelete: { displayName: string } | null | undefined,
  fallbackName: string,
): string => pendingDelete?.displayName ?? lastPendingDelete?.displayName ?? fallbackName;
