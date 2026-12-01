import type { CompanyDTO } from '@/shared/api/kubb';

export const ADMIN_APP_COMPANY_STATUS_VALUES = ['active', 'frozen'] as const;

export type AdminAppCompanyStatus = (typeof ADMIN_APP_COMPANY_STATUS_VALUES)[number];

export const resolveAdminAppCompanyStatus = (
  company: Pick<CompanyDTO, 'is_delete'>,
): AdminAppCompanyStatus => {
  return company.is_delete ? 'frozen' : 'active';
};

export const matchesAdminAppCompanyStatus = (
  company: Pick<CompanyDTO, 'is_delete'>,
  status: AdminAppCompanyStatus | 'all',
): boolean => {
  return status === 'all' || resolveAdminAppCompanyStatus(company) === status;
};
