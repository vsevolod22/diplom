import type { ProjectInfoFormValues } from '../../../model/form/project-info-form.control';
import type { ProjectTeamMember } from '../../../model/types';

export type CreateProjectStep = 'info' | 'members' | 'integrations';

export interface CreateProjectDialogSubmitPayload {
  info: ProjectInfoFormValues;
  members: ProjectTeamMember[];
}
