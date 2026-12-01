import type { Participant } from '@/features/participants';
import type { ProjectCreateDTO } from '@/shared/api/kubb/types';
import { useCallback } from 'react';
import type { ProjectInfoFormValues } from '../../../model/form/project-info-form.control';
import { prepareCreateProjectMutationRequest } from '../../../model/utils/submit';
import { toProjectTeamMembers } from '../../../model/utils/create-project-submit';
import type { CreateProjectDialogSubmitPayload } from '../types/create-project-dialog.types';

interface UseCreateProjectSubmitParams {
  currentUserId: string | null;
  currentUserCompanyId: string | null;
  projectInfo: ProjectInfoFormValues | null;
  participants: Participant[];
  fallbackName: string;
  isCreatingProject: boolean;
  createdProjectId: string | null;
  onSubmit?: (data: CreateProjectDialogSubmitPayload) => void;
  createProject: (data: ProjectCreateDTO) => void;
}

export const useCreateProjectSubmit = ({
  currentUserId,
  currentUserCompanyId,
  projectInfo,
  participants,
  fallbackName,
  isCreatingProject,
  createdProjectId,
  onSubmit,
  createProject,
}: UseCreateProjectSubmitParams) => {
  return useCallback(() => {
    const companyId = currentUserCompanyId ?? undefined;

    if (!projectInfo || !currentUserId || !companyId) {
      return false;
    }

    if (isCreatingProject || createdProjectId) {
      return false;
    }

    const memberIds = participants.map((member) => member.id);
    const allMemberIds = [currentUserId, ...memberIds.filter((id) => id !== currentUserId)];
    const projectData = prepareCreateProjectMutationRequest({
      companyId,
      members: allMemberIds,
      projectInfo,
    });
    const projectTeamMembers = toProjectTeamMembers(participants, fallbackName);

    onSubmit?.({ info: projectInfo, members: projectTeamMembers });
    createProject(projectData);
    return true;
  }, [
    createProject,
    createdProjectId,
    currentUserCompanyId,
    currentUserId,
    fallbackName,
    isCreatingProject,
    onSubmit,
    participants,
    projectInfo,
  ]);
};
