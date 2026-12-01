import type { QueryClient } from '@tanstack/react-query';
import {
  companiesGetListCompaniesApiV1CompanyQueryKey,
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey,
  type CompanyDTO,
} from '@/shared/api/kubb';
import type { ResponseConfig } from '@/shared/api/request-client';

export const invalidateAdminAppCompanyLists = async (queryClient: QueryClient) => {
  await queryClient.invalidateQueries({
    queryKey: companiesGetListCompaniesApiV1CompanyQueryKey(),
  });
};

export const setAdminAppCompanyDetailCache = (queryClient: QueryClient, company: CompanyDTO) => {
  queryClient.setQueryData(
    companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey({ company_id: company.id }),
    (current: ResponseConfig<CompanyDTO> | undefined) => {
      if (current) {
        return {
          ...current,
          data: company,
        };
      }

      return {
        data: company,
        headers: new Headers(),
        status: 200,
        statusText: 'OK',
      } satisfies ResponseConfig<CompanyDTO>;
    },
  );
};
