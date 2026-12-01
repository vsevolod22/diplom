import { zodResolver } from '@hookform/resolvers/zod';
import { defaultProjectFormValues, projectFormSchema, type ProjectFormValues } from './project-form.schema';

export const ProjectInfoFormSchema = projectFormSchema;

export type ProjectInfoFormValues = ProjectFormValues;

export const defaultProjectInfoValues: ProjectInfoFormValues = defaultProjectFormValues;

export const projectInfoFormResolver = zodResolver(ProjectInfoFormSchema);
