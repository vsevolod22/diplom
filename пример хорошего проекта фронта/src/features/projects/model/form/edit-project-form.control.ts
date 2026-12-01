import { zodResolver } from '@hookform/resolvers/zod';
import { defaultProjectFormValues, projectFormSchema, type ProjectFormValues } from './project-form.schema';

const EditProjectFormSchema = projectFormSchema;

export type EditProjectFormValues = ProjectFormValues;

export const defaultEditProjectValues: EditProjectFormValues = defaultProjectFormValues;

export const editProjectFormResolver = zodResolver(EditProjectFormSchema);
