import {
  companiesGetListCompaniesApiV1CompanyQueryOptions,
  companiesGetOneCompanyApiV1CompanyCompanyIdPathParamsSchema,
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryOptions,
  useCompaniesGetListCompaniesApiV1Company,
  useCompaniesGetOneCompanyApiV1CompanyCompanyId,
  type CompanyDTO,
} from '@/shared/api/kubb';
import type { CompaniesGetListCompaniesApiV1CompanyQueryParams } from '@/shared/api/kubb/types';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { matchesAdminAppCompanyStatus } from '../company-status';
import type { AdminAppCompaniesRegistryFilters } from '../form/schema';

export const getAdminAppCompaniesRegistryParams = (
  filters: AdminAppCompaniesRegistryFilters,
): CompaniesGetListCompaniesApiV1CompanyQueryParams => {
  const title = filters.title.trim();

  return {
    title: title.length > 0 ? title : undefined,
  };
};

const filterAdminAppCompanies = (
  companies: CompanyDTO[],
  filters: AdminAppCompaniesRegistryFilters,
): CompanyDTO[] => {
  return companies.filter((company) => matchesAdminAppCompanyStatus(company, filters.status));
};

export const adminAppCompaniesQueries = {
  detail: (companyId: string) =>
    companiesGetOneCompanyApiV1CompanyCompanyIdQueryOptions({ company_id: companyId }, kubbAuthClientConfig),
  list: (filters: AdminAppCompaniesRegistryFilters) =>
    companiesGetListCompaniesApiV1CompanyQueryOptions(
      {
        params: getAdminAppCompaniesRegistryParams(filters),
      },
      kubbAuthClientConfig,
    ),
};

const resolveErrorMessage = (error: unknown): string | undefined => {
  const parsedError = parseApiError(error);

  if (typeof parsedError.detail === 'string') {
    return parsedError.detail;
  }

  return parsedError.message;
};

export const useAdminAppCompaniesRegistryQuery = (filters: AdminAppCompaniesRegistryFilters) => {
  const query = useCompaniesGetListCompaniesApiV1Company<CompanyDTO[]>(
    {
      params: getAdminAppCompaniesRegistryParams(filters),
    },
    {
      client: kubbAuthClientConfig,
      query: {
        select: (response) => filterAdminAppCompanies(response.data, filters),
      },
    },
  );

  return {
    ...query,
    companies: query.data ?? [],
    errorMessage: query.isError ? resolveErrorMessage(query.error) : undefined,
  };
};

export const useAdminAppCompanyDetailsQuery = (companyId: string | undefined) => {
  const parsedPathParams = companiesGetOneCompanyApiV1CompanyCompanyIdPathParamsSchema.safeParse({
    company_id: companyId,
  });
  const resolvedCompanyId = parsedPathParams.success ? parsedPathParams.data.company_id : '';

  const query = useCompaniesGetOneCompanyApiV1CompanyCompanyId(
    {
      company_id: resolvedCompanyId,
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: parsedPathParams.success,
        select: (response) => response.data,
      },
    },
  );

  return {
    ...query,
    company: query.data ?? null,
    errorMessage: query.isError ? resolveErrorMessage(query.error) : undefined,
    isRouteParamValid: parsedPathParams.success,
  };
};
