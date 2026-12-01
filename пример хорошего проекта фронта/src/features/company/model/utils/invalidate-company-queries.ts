import type { QueryKey, QueryClient } from '@tanstack/react-query';
import {
  companiesGetListCompaniesApiV1CompanyQueryKey,
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey,
} from '@/shared/api/kubb';
import { extractPathParamFromQueryKey, isGetPathQueryKey } from '@/shared/api/query-key-utils';

const COMPANY_DETAIL_PATH = '/api/v1/company/{company_id}/';
const COMPANY_USERS_PATH = '/api/v1/company-user/{company_id}/';

const isCompanyScopedQueryKey = (queryKey: QueryKey, path: string, companyId?: string) => {
  if (!isGetPathQueryKey(queryKey, path)) {
    return false;
  }

  if (!companyId) {
    return true;
  }

  return extractPathParamFromQueryKey(queryKey, 'company_id') === companyId;
};

/**
 * Сбрасывает кеш запросов, связанных с компанией.
 * @param queryClient QueryClient текущего React Query provider.
 * @param companyId Идентификатор компании для точечной инвалидиации.
 * @returns Promise завершения инвалидиации.
 */
export const invalidateCompanyQueries = async (queryClient: QueryClient, companyId?: string) => {
  const normalizedCompanyId = companyId?.trim();

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: companiesGetListCompaniesApiV1CompanyQueryKey() }),
    queryClient.invalidateQueries({
      queryKey: normalizedCompanyId
        ? companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey({ company_id: normalizedCompanyId })
        : undefined,
      predicate: (query) =>
        isCompanyScopedQueryKey(query.queryKey, COMPANY_DETAIL_PATH, normalizedCompanyId),
    }),
    queryClient.invalidateQueries({
      predicate: (query) =>
        isCompanyScopedQueryKey(query.queryKey, COMPANY_USERS_PATH, normalizedCompanyId),
    }),
  ]);
};
