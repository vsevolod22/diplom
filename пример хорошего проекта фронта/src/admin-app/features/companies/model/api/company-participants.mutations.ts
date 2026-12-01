import { useQueryClient } from '@tanstack/react-query';
import {
  useCompanyMembersAddUsersToCompanyManyApiV1CompanyUserCompanyIdAddUsersMany,
  useCompanyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsers,
  useCompanyMembersDeleteCompanyUserApiV1CompanyUserCompanyIdUserId,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import type { AllRolesEnumKey, CompanyUserCreateDTO } from '@/shared/api/kubb/types';
import { invalidateAdminCompanyParticipants } from '../utils/invalidate-admin-company-participants';
import { resolveCompanyParticipantsErrorMessage } from '../utils/company-participants';

export const useAdminAppAddCompanyParticipantMutation = (companyId: string | null) => {
  const queryClient = useQueryClient();
  const mutation = useCompanyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsers({
    ...kubbAuthHookClientOptions,
  });

  return {
    ...mutation,
    addParticipantAsync: async ({ email, role }: { email: string; role: AllRolesEnumKey }) => {
      if (!companyId) {
        return;
      }

      await mutation.mutateAsync({
        company_id: companyId,
        data: {
          email,
          role,
        },
      });

      await invalidateAdminCompanyParticipants(queryClient, companyId);
    },
    errorMessage: mutation.isError ? resolveCompanyParticipantsErrorMessage(mutation.error) : undefined,
  };
};

export const useAdminAppAddCompanyParticipantsManyMutation = (companyId: string | null) => {
  const queryClient = useQueryClient();
  const mutation = useCompanyMembersAddUsersToCompanyManyApiV1CompanyUserCompanyIdAddUsersMany({
    ...kubbAuthHookClientOptions,
  });

  return {
    ...mutation,
    addParticipantsAsync: async (participants: CompanyUserCreateDTO[]) => {
      if (!companyId || participants.length === 0) {
        return;
      }

      await mutation.mutateAsync({
        company_id: companyId,
        data: participants,
      });

      await invalidateAdminCompanyParticipants(queryClient, companyId);
    },
    errorMessage: mutation.isError ? resolveCompanyParticipantsErrorMessage(mutation.error) : undefined,
  };
};

export const useAdminAppRemoveCompanyParticipantMutation = (companyId: string | null) => {
  const queryClient = useQueryClient();
  const mutation = useCompanyMembersDeleteCompanyUserApiV1CompanyUserCompanyIdUserId({
    ...kubbAuthHookClientOptions,
  });

  return {
    ...mutation,
    removeParticipantAsync: async (userId: string) => {
      if (!companyId) {
        return;
      }

      await mutation.mutateAsync({
        company_id: companyId,
        user_id: userId,
      });

      await invalidateAdminCompanyParticipants(queryClient, companyId);
    },
    errorMessage: mutation.isError ? resolveCompanyParticipantsErrorMessage(mutation.error) : undefined,
  };
};
