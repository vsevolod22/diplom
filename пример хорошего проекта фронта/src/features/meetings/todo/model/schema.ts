import { z } from 'zod';

export const priorityOptions = [
  { value: 'high', label: 'Высокий' },
  { value: 'medium', label: 'Средний' },
  { value: 'low', label: 'Низкий' },
] as const;

export const todoPrioritySchema = z.enum(['low', 'medium', 'high']);

export const summaryTodoSchema = z.object({
  todo_id: z.string().trim().optional(),
  content: z.string().trim().min(1, 'Опишите задачу'),
  due: z.string().nullable().default(null),
  priority: todoPrioritySchema.default('medium'),
  tags: z.array(z.string().trim()).default([]),
  assignee_ids: z.array(z.string().trim()).default([]),
  assignee_users: z
    .array(
      z.object({
        id: z.string().optional(),
        full_name: z.string().nullable().optional(),
        email: z.string().nullable().optional(),
      }),
    )
    .default([]),
});

export type SummaryTodoFormValue = z.infer<typeof summaryTodoSchema>;

export type MeetingTodoFormValues = {
  to_do: SummaryTodoFormValue[];
};
