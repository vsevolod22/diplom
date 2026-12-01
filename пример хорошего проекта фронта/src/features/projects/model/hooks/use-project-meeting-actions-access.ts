import type { ProjectDTO } from '@/shared/api/kubb/types';
import { useProjectUsers } from '../api/use-project-users';
import {
  resolveProjectMemberIsInvited,
  resolveProjectMemberUserId,
  toProjectMembers,
} from '../utils/project-members';

export const useProjectMeetingActionsAccess = (
  projectId: string | undefined,
  userId: string | null | undefined,
  project: ProjectDTO | undefined,
) => {
  const { users: projectUsers = [], isLoading: isProjectUsersLoading } = useProjectUsers(
    projectId,
    undefined,
    Boolean(projectId),
  );

  const currentProjectMember = toProjectMembers(projectUsers).find(
    (member) => resolveProjectMemberUserId(member) === (userId ?? null),
  );
  const fallbackProjectMember = toProjectMembers(project?.members).find(
    (member) => resolveProjectMemberUserId(member) === (userId ?? null),
  );
  const resolvedCurrentProjectMember = currentProjectMember ?? fallbackProjectMember;

  return !isProjectUsersLoading && !resolveProjectMemberIsInvited(resolvedCurrentProjectMember);
};
