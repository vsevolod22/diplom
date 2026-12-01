import { useCompaniesGetOneCompanyApiV1CompanyCompanyId } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';

import { mapCompanyDtoToCompany } from '../../model/mappers/company-member.mappers';
import type { Company } from '../types/company';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';

interface UseCompanyDetailsOptions {
  enabled?: boolean;
}

/**
 * Загружает данные компании и преобразует ответ API в доменную модель.
 * @param companyId Идентификатор компании для запроса.
 * @param options Дополнительные настройки запроса.
 * @returns Состояние запроса, объект компании и текст ошибки загрузки.
 */
export const useCompanyDetails = (companyId?: string, options?: UseCompanyDetailsOptions) => {
  const query = useCompaniesGetOneCompanyApiV1CompanyCompanyId<Company>(
    {
      company_id: companyId ?? '',
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: Boolean(companyId) && options?.enabled !== false,
        select: (response) => mapCompanyDtoToCompany(response.data),
      },
    },
  );

  const errorMessage = query.isError
    ? formatApiErrorMessage(parseApiError(query.error).detail) ??
      'Не удалось загрузить данные компании.'
    : undefined;

  return {
    company: query.data ?? null,
    hasData: query.data != null,
    isLoading: query.isLoading,
    isInitialLoading: query.isLoading && query.data == null,
    isSuccess: query.isSuccess,
    isError: query.isError,
    error: query.error,
    errorMessage,
    refetch: query.refetch,
  };
};
