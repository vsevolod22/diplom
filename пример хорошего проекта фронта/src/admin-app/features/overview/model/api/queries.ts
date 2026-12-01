import { useStatRouterGetStatApiV1AdminStat, type StatDTO } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';

interface AdminAppOverviewStatsQueryParams {
  days?: number;
}

const resolveAdminAppOverviewErrorMessage = (error: unknown): string | undefined => {
  const parsedError = parseApiError(error);

  if (typeof parsedError.detail === 'string') {
    return parsedError.detail;
  }

  return parsedError.message;
};

export const useAdminAppOverviewStatsQuery = ({ days }: AdminAppOverviewStatsQueryParams = {}) => {
  const query = useStatRouterGetStatApiV1AdminStat<StatDTO>(
    {
      params: {
        days,
      },
    },
    {
      client: kubbAuthClientConfig,
      query: {
        select: (response) => response.data,
      },
    },
  );

  return {
    ...query,
    errorMessage: query.isError ? resolveAdminAppOverviewErrorMessage(query.error) : undefined,
    stats: query.data ?? null,
  };
};
