import { projectCreateDTOSchema, projectUpdateDTOSchema } from '@/shared/api/kubb/zod';
import type { ProjectCreateDTO, ProjectUpdateDTO } from '@/shared/api/kubb/types';

import type { ProjectInfoFormValues } from '../form/project-info-form.control';
import type { ProjectAboutFormValues } from '../form/project-about-form.control';

interface PrepareCreateProjectMutationRequestParams {
  companyId: string;
  members: string[];
  projectInfo: ProjectInfoFormValues;
}

export const prepareCreateProjectMutationRequest = ({
  companyId,
  members,
  projectInfo,
}: PrepareCreateProjectMutationRequestParams): ProjectCreateDTO => {
  return projectCreateDTOSchema.parse({
    title: projectInfo.name,
    desc: projectInfo.description,
    status: projectInfo.status,
    members: [...members],
    company_id: companyId,
  });
};

interface PrepareUpdateProjectMutationRequestParams {
  values: Pick<ProjectAboutFormValues, 'name' | 'description' | 'status'>;
}

export const prepareUpdateProjectMutationRequest = ({
  values,
}: PrepareUpdateProjectMutationRequestParams): ProjectUpdateDTO => {
  return projectUpdateDTOSchema.parse({
    title: values.name,
    desc: values.description,
    status: values.status,
  });
};
