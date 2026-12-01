import type { ProjectDTO } from '@/shared/api/kubb/types';
import type { ProjectAboutFormValues } from '../form/project-about-form.control';

export type NormalizedProjectAboutValues = {
  name: string;
  description: string;
  status: ProjectAboutFormValues['status'];
};

export const mapProjectToAboutFormValues = (project: ProjectDTO): ProjectAboutFormValues => ({
  name: project.title || '',
  description: project.desc || '',
  status: project.status || 'active',
});

export const normalizeProjectAboutValues = (
  values: ProjectAboutFormValues,
): NormalizedProjectAboutValues => ({
  name: values.name,
  description: values.description,
  status: values.status,
});

export const areProjectAboutValuesEqual = (
  a: NormalizedProjectAboutValues | null | undefined,
  b: NormalizedProjectAboutValues | null | undefined,
): boolean => {
  if (!a || !b) {
    return false;
  }

  return a.name === b.name && a.description === b.description && a.status === b.status;
};
