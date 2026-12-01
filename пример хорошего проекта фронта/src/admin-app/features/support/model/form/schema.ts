import {
  ticketFrontendPrioritySchema,
  ticketFrontendStatusSchema,
  ticketAttachmentDTOSchema,
  ticketListItemDTOSchema,
  ticketOwnerKeyEnum,
  ticketOwnerKeySchema,
  ticketPostDTOSchema,
} from '@/shared/api/kubb';
import { z } from 'zod/v4';

export const ADMIN_APP_SUPPORT_OWNER_FILTER_VALUES = [
  'all',
  'unassigned',
  ...Object.values(ticketOwnerKeyEnum),
] as const;
export const ADMIN_APP_SUPPORT_OWNER_ASSIGNMENT_VALUES = [
  'unassigned',
  ...Object.values(ticketOwnerKeyEnum),
] as const;

export const adminAppSupportStatusSchema = ticketFrontendStatusSchema;
export const adminAppSupportOwnerFilterSchema = z.enum(ADMIN_APP_SUPPORT_OWNER_FILTER_VALUES);
export const adminAppSupportOwnerAssignmentSchema = z.union([z.literal('unassigned'), ticketOwnerKeySchema]);

export const adminAppSupportFilterOptionSchema = z.object({
  count: z.number().int().nonnegative(),
  label: z.string().trim().min(1),
  value: z.string().trim().min(1),
});

export const adminAppSupportFilterOptionsSchema = z.object({
  companies: z.array(adminAppSupportFilterOptionSchema),
});

export const adminAppSupportTicketSchema = ticketListItemDTOSchema.extend({
  created_at: z.iso.datetime(),
  files: z
    .array(ticketAttachmentDTOSchema)
    .nullish()
    .transform((files) => files ?? []),
  id: z.int(),
  owner_key: z.union([z.null(), ticketOwnerKeySchema]).default(null),
  posts: z
    .array(ticketPostDTOSchema)
    .nullish()
    .transform((posts) => posts ?? []),
  priority: ticketFrontendPrioritySchema,
  status: adminAppSupportStatusSchema,
  updated_at: z.iso.datetime(),
});

export const adminAppSupportFiltersSchema = z.object({
  company: z.string().trim().max(120, 'Выберите компанию из списка или очистите фильтр'),
  owner: adminAppSupportOwnerFilterSchema,
  query: z.string().trim().max(120, 'Введите не больше 120 символов для поиска'),
  status: z.union([z.literal('all'), adminAppSupportStatusSchema]),
});

export const adminAppSupportStatusUpdateFormSchema = z.object({
  note: z.string().trim().max(500, 'Добавьте не больше 500 символов в комментарии'),
  owner: adminAppSupportOwnerAssignmentSchema,
  status: adminAppSupportStatusSchema,
});

export type AdminAppSupportTicket = z.output<typeof adminAppSupportTicketSchema>;
export type AdminAppSupportStatus = z.output<typeof adminAppSupportStatusSchema>;
export type AdminAppSupportOwnerFilter = z.output<typeof adminAppSupportOwnerFilterSchema>;
export type AdminAppSupportOwnerAssignment = z.output<typeof adminAppSupportOwnerAssignmentSchema>;
export type AdminAppSupportFilterOptions = z.output<typeof adminAppSupportFilterOptionsSchema>;
export type AdminAppSupportFilters = z.output<typeof adminAppSupportFiltersSchema>;
export type AdminAppSupportStatusUpdateFormValues = z.output<typeof adminAppSupportStatusUpdateFormSchema>;

export const ADMIN_APP_SUPPORT_STATUS_LABELS: Record<AdminAppSupportStatus, string> = {
  new: 'Новое',
  in_progress: 'В работе',
  waiting_company: 'Ждём клиента',
  resolved: 'Решено',
};

export const ADMIN_APP_SUPPORT_OWNER_LABELS: Record<AdminAppSupportOwnerAssignment, string> = {
  unassigned: 'Без ответственного',
  operations: 'Операции',
  success: 'Сопровождение',
  platform: 'Платформа',
};

export const adminAppSupportDefaultFilters = {
  company: 'all',
  owner: 'all',
  query: '',
  status: 'all',
} satisfies AdminAppSupportFilters;

export const adminAppSupportStatusUpdateDefaultValues = {
  note: '',
  owner: 'unassigned',
  status: 'new',
} satisfies AdminAppSupportStatusUpdateFormValues;

export const createAdminAppSupportStatusFormDefaultValues = (
  ticket: AdminAppSupportTicket | null,
): AdminAppSupportStatusUpdateFormValues => {
  if (!ticket) {
    return adminAppSupportStatusUpdateDefaultValues;
  }

  return {
    note: '',
    owner: ticket.owner_key ?? 'unassigned',
    status: ticket.status,
  };
};
