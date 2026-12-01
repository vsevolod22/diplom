import { useQueryClient } from '@tanstack/react-query';
import {
  useCrudLogoCompanyRouterUpdateCompanyLogoApiV1CompanyEntityIdLogo,
  type CompanyDTO,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import type { ResponseConfig } from '@/shared/api/request-client';
import { companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey } from '@/shared/api/kubb';
import { invalidateAdminAppCompanyLists } from '../utils/company-cache';
import { resolveAdminAppCompanyMutationErrorMessage } from '../utils/company-mutation-error';

type AdminCompanyCacheData = CompanyDTO & {
  __logoVersion?: number;
};

export const useAdminAppUpdateCompanyLogoMutation = () => {
  const queryClient = useQueryClient();

  const mutation = useCrudLogoCompanyRouterUpdateCompanyLogoApiV1CompanyEntityIdLogo({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess: async (response, variables) => {
        queryClient.setQueryData(
          companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey({
            company_id: variables.entity_id,
          }),
          (current: ResponseConfig<AdminCompanyCacheData> | undefined) => {
            if (!current) {
              return current;
            }

            const nextLogoVersion = Date.now();

            return {
              ...current,
              data: {
                ...current.data,
                image_url: response.data.url,
                __logoVersion: nextLogoVersion,
              },
            };
          },
        );

        await invalidateAdminAppCompanyLists(queryClient);
      },
    },
  });

  return {
    ...mutation,
    updateCompanyLogoAsync: async (companyId: string, file: File) => {
      const response = await mutation.mutateAsync({
        entity_id: companyId,
        data: {
          file,
        },
      });

      return response.data.url;
    },
    errorMessage: mutation.isError ? resolveAdminAppCompanyMutationErrorMessage(mutation.error) : undefined,
  };
};
