import { useQueryClient } from '@tanstack/react-query';
import {
  useCompaniesCreateCompanyApiV1Company,
  useCompaniesDeleteCompanyApiV1CompanyCompanyId,
  useCompaniesUpdateCompanyApiV1CompanyCompanyId,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import type {
  CompaniesCreateCompanyApiV1CompanyMutationRequest,
  CompaniesUpdateCompanyApiV1CompanyCompanyIdMutationRequest,
} from '@/shared/api/kubb/types';
import { invalidateAdminAppCompanyLists, setAdminAppCompanyDetailCache } from '../utils/company-cache';
import { resolveAdminAppCompanyMutationErrorMessage } from '../utils/company-mutation-error';

export const useAdminAppCreateCompanyMutation = () => {
  const queryClient = useQueryClient();

  const mutation = useCompaniesCreateCompanyApiV1Company({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess: async (response) => {
        setAdminAppCompanyDetailCache(queryClient, response.data);
        await invalidateAdminAppCompanyLists(queryClient);
      },
    },
  });

  return {
    ...mutation,
    createCompanyAsync: async (data: CompaniesCreateCompanyApiV1CompanyMutationRequest) => {
      const response = await mutation.mutateAsync({ data });
      return response.data;
    },
    errorMessage: mutation.isError ? resolveAdminAppCompanyMutationErrorMessage(mutation.error) : undefined,
  };
};

export const useAdminAppUpdateCompanyMutation = () => {
  const queryClient = useQueryClient();

  const mutation = useCompaniesUpdateCompanyApiV1CompanyCompanyId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess: async (response) => {
        setAdminAppCompanyDetailCache(queryClient, response.data);
        await invalidateAdminAppCompanyLists(queryClient);
      },
    },
  });

  return {
    ...mutation,
    updateCompanyAsync: async (
      companyId: string,
      data: CompaniesUpdateCompanyApiV1CompanyCompanyIdMutationRequest,
    ) => {
      const response = await mutation.mutateAsync({ company_id: companyId, data });
      return response.data;
    },
    errorMessage: mutation.isError ? resolveAdminAppCompanyMutationErrorMessage(mutation.error) : undefined,
  };
};

export const useAdminAppDeleteCompanyMutation = () => {
  const queryClient = useQueryClient();

  const mutation = useCompaniesDeleteCompanyApiV1CompanyCompanyId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSuccess: async (response) => {
        setAdminAppCompanyDetailCache(queryClient, response.data);
        await invalidateAdminAppCompanyLists(queryClient);
      },
    },
  });

  return {
    ...mutation,
    deleteCompanyAsync: async (companyId: string) => {
      const response = await mutation.mutateAsync({ company_id: companyId });
      return response.data;
    },
    errorMessage: mutation.isError ? resolveAdminAppCompanyMutationErrorMessage(mutation.error) : undefined,
  };
};
