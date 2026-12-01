import { useCurrentUser } from '@/features/auth';
import type { Participant } from '@/features/participants';
import { useCallback, useMemo } from 'react';
import type { ProjectMember } from '../utils/project-members';
import {
  findProjectMemberByUserId,
  resolveHasElevatedProjectRole,
  resolveIsProjectCreator,
  resolveIsProjectParticipantRemovalDisabled,
  resolveProjectMemberRole,
} from '../utils/project-settings-access';

interface UseProjectAccessPermissionsParams {
  creatorId?: string | null;
  projectMembers: ProjectMember[];
}

export const useProjectAccessPermissions = ({
  creatorId,
  projectMembers,
}: UseProjectAccessPermissionsParams) => {
  const { user } = useCurrentUser();
  const userId = user?.id ?? null;
  const companyId = user?.company_id ?? null;

  const currentProjectMember = useMemo(
    () => findProjectMemberByUserId(projectMembers, userId),
    [projectMembers, userId],
  );
  const currentProjectRole = useMemo(
    () => resolveProjectMemberRole(currentProjectMember),
    [currentProjectMember],
  );
  const isCurrentUserCreator = resolveIsProjectCreator({
    currentUserId: userId,
    creatorId,
    currentMember: currentProjectMember,
  });
  const canManageParticipants = isCurrentUserCreator || resolveHasElevatedProjectRole(currentProjectRole);

  const isRemoveDisabled = useCallback(
    (participant: Participant) =>
      resolveIsProjectParticipantRemovalDisabled({
        participantId: participant.id,
        creatorId,
        currentUserId: userId,
        canManageParticipants,
        participantIsInvited: participant.isInvited === true,
      }),
    [canManageParticipants, creatorId, userId],
  );

  return {
    canManageParticipants,
    companyId,
    currentProjectRole,
    isCurrentUserCreator,
    isRemoveDisabled,
    userId,
  };
};
