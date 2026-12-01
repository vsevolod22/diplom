import type { QueryClient } from '@tanstack/react-query';
import {
  companiesGetListCompaniesApiV1CompanyQueryKey,
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey,
  companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryKey,
} from '@/shared/api/kubb';

export const invalidateAdminCompanyParticipants = async (queryClient: QueryClient, companyId: string) => {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryKey({
        company_id: companyId,
      }),
    }),
    queryClient.invalidateQueries({
      queryKey: companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryKey(
        { company_id: companyId },
        { include_invited: true },
      ),
    }),
    queryClient.invalidateQueries({
      queryKey: companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey({ company_id: companyId }),
    }),
    queryClient.invalidateQueries({
      queryKey: companiesGetListCompaniesApiV1CompanyQueryKey(),
    }),
  ]);
};
