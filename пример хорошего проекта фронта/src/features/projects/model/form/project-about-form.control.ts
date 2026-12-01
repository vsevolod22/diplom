import { zodResolver } from '@hookform/resolvers/zod';
import { defaultProjectFormValues, projectFormSchema, type ProjectFormValues } from './project-form.schema';

const ProjectAboutFormSchema = projectFormSchema;

export type ProjectAboutFormValues = ProjectFormValues;

export const defaultProjectAboutValues: ProjectAboutFormValues = defaultProjectFormValues;

export const projectAboutFormResolver = zodResolver(ProjectAboutFormSchema);
