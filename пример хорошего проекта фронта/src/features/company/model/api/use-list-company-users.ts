import { useCompanyMembersGetListCompanyUserApiV1CompanyUserCompanyId } from '@/shared/api/kubb';
import type { CompanyMemberDTO } from '@/shared/api/kubb/types';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';

/**
 * Загружает пользователей компании.
 * @param companyId Идентификатор компании для запроса списка.
 * @param enabled Флаг, который включает или отключает запрос.
 * @returns Список пользователей, сообщение об ошибке и состояние запроса.
 */
export function useListCompanyUsers(companyId: string | null, enabled = true) {
  const isEnabled = Boolean(enabled && companyId);
  const query = useCompanyMembersGetListCompanyUserApiV1CompanyUserCompanyId(
    {
      company_id: companyId ?? '',
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: isEnabled,
        select: (response): CompanyMemberDTO[] => response.data,
      },
    },
  );
  const errorMessage = query.isError ? formatApiErrorMessage(parseApiError(query.error).detail) : undefined;

  return {
    users: query.data ?? [],
    isLoading: query.isLoading,
    isSuccess: query.isSuccess,
    isError: query.isError,
    error: query.error,
    errorMessage,
    refetch: query.refetch,
  };
}
