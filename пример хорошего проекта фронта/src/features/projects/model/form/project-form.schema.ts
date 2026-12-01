import { z } from 'zod';
import { VALIDATION_MESSAGES } from './validation-messages';

export const projectFormSchema = z.object({
  name: z.string().min(1, VALIDATION_MESSAGES.project_name_required),
  description: z.string().min(1, VALIDATION_MESSAGES.project_description_required),
  status: z.enum(['active', 'frozen', 'archive'] as const),
});

export type ProjectFormValues = z.infer<typeof projectFormSchema>;

export const defaultProjectFormValues: ProjectFormValues = {
  name: '',
  description: '',
  status: 'active',
};
