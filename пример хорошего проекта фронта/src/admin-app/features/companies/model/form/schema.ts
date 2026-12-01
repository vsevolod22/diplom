import { z } from 'zod/v4';
import { companyCreateDTOSchema, companyUpdateDTOSchema } from '@/shared/api/kubb/zod';
import { ADMIN_APP_COMPANY_STATUS_VALUES } from '../company-status';

export const ADMIN_APP_COMPANIES_STATUS_FILTER_VALUES = ['all', ...ADMIN_APP_COMPANY_STATUS_VALUES] as const;

export const adminAppCompaniesRegistryFiltersSchema = z.object({
  title: z.string().trim().max(120, 'Введите не больше 120 символов для названия'),
  status: z.enum(ADMIN_APP_COMPANIES_STATUS_FILTER_VALUES),
});

export type AdminAppCompaniesRegistryFilters = z.output<typeof adminAppCompaniesRegistryFiltersSchema>;

export const adminAppCompaniesDefaultFilters = {
  title: '',
  status: 'all',
} satisfies AdminAppCompaniesRegistryFilters;

export const adminAppCompanyModalFormSchema = companyUpdateDTOSchema.extend({
  title: z.string().trim().min(1, 'Введите название компании').max(120, 'Введите не больше 120 символов'),
  desc: z.string().trim().max(2000, 'Введите не больше 2000 символов').default(''),
});

export type AdminAppCompanyModalFormValues = z.input<typeof adminAppCompanyModalFormSchema>;

export const adminAppCompanyCreateFormSchema = companyCreateDTOSchema.omit({ id: true }).extend({
  title: z.string().trim().min(1, 'Введите название компании').max(120, 'Введите не больше 120 символов'),
  desc: z.string().trim().max(2000, 'Введите не больше 2000 символов').default(''),
  email: z.string().trim().email('Введите корректный email пользователя'),
});

export type AdminAppCompanyCreateFormValues = z.input<typeof adminAppCompanyCreateFormSchema>;

export const toAdminAppCompanyCreatePayload = (values: AdminAppCompanyCreateFormValues) =>
  companyCreateDTOSchema.parse({
    id: null,
    title: values.title,
    desc: values.desc,
    email: values.email,
  });
