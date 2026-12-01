import { useCurrentUser } from '@/features/auth';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import { useMemo } from 'react';
import { useProjectUsers } from '../api/use-project-users';
import {
  findProjectMemberByUserId,
  resolveIsProjectCreator,
  resolveProjectMemberRole,
} from '../utils/project-settings-access';
import { toProjectMembers } from '../utils/project-members';

interface UseProjectSettingsAccessParams {
  projectId: string;
  project?: ProjectDTO;
}

export const useProjectSettingsAccess = ({ projectId, project }: UseProjectSettingsAccessParams) => {
  const { user } = useCurrentUser();
  const userId = user?.id ?? null;
  const { users: projectUsers = [] } = useProjectUsers(projectId, undefined, true);

  const normalizedProjectUsers = useMemo(() => toProjectMembers(projectUsers), [projectUsers]);
  const fallbackMembers = useMemo(() => toProjectMembers(project?.members), [project?.members]);

  const currentMemberFromProjectUsers = useMemo(() => {
    return findProjectMemberByUserId(normalizedProjectUsers, userId);
  }, [normalizedProjectUsers, userId]);

  const fallbackCurrentMember = useMemo(() => {
    return findProjectMemberByUserId(fallbackMembers, userId);
  }, [fallbackMembers, userId]);

  const currentMember = currentMemberFromProjectUsers ?? fallbackCurrentMember;
  const currentProjectRole = resolveProjectMemberRole(currentMember);
  const isCurrentUserCreator = resolveIsProjectCreator({
    currentUserId: userId,
    creatorId: project?.creator_id,
    currentMember,
  });
  const hasElevatedSettingsAccess = isCurrentUserCreator || currentProjectRole === 'admin';

  return {
    effectiveRole: currentProjectRole,
    hasElevatedSettingsAccess,
    canDeleteProject: hasElevatedSettingsAccess,
  };
};
