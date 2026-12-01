import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import {
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey,
  useCompanyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsers,
  useCompanyMembersDeleteCompanyUserApiV1CompanyUserCompanyIdUserId,
  useCompanyMembersPatchCompanyUserApiV1CompanyUserCompanyIdUserId,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import type { ResponseConfig } from '@/shared/api/request-client';
import type { CompanyDTO } from '@/shared/api/kubb/types';
import type { UserRole } from '@/shared/constants/roles';

import { invalidateCompanyQueries } from '../utils/invalidate-company-queries';
import type { CompanyMemberId } from '../types/company';

interface AddCompanyMemberOptions {
  companyId: string;
  email: string;
  fullName: string;
  imageUrl?: string | null;
  role: UserRole;
  spec: string;
}

interface UpdateCompanyMemberOptions {
  companyId: string;
  memberId: CompanyMemberId;
  role: UserRole;
  spec: string;
}

interface DeleteCompanyMemberOptions {
  companyId: string;
  memberId: CompanyMemberId;
}

/**
 * Возвращает операции для добавления, обновления и удаления участников компании.
 * @returns Методы работы с участниками и флаги текущих мутаций.
 */
export const useCompanyMemberService = () => {
  const queryClient = useQueryClient();

  const updateCompanyDetailCache = useCallback(
    (
      companyId: string,
      updater: (company: CompanyDTO) => CompanyDTO,
    ) => {
      queryClient.setQueryData<ResponseConfig<CompanyDTO>>(
        companiesGetOneCompanyApiV1CompanyCompanyIdQueryKey({ company_id: companyId }),
        (current) => {
          if (!current?.data) {
            return current;
          }

          return {
            ...current,
            data: updater(current.data),
          };
        },
      );
    },
    [queryClient],
  );

  const invalidateRelatedCompanyQueries = useCallback(
    async (companyId: string) => {
      await invalidateCompanyQueries(queryClient, companyId);
    },
    [queryClient],
  );

  const addMemberMutation = useCompanyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsers({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSettled: (_response, _error, variables) => {
        void invalidateRelatedCompanyQueries(variables.company_id);
      },
    },
  });

  const updateMemberMutation = useCompanyMembersPatchCompanyUserApiV1CompanyUserCompanyIdUserId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSettled: (_response, _error, variables) => {
        void invalidateRelatedCompanyQueries(variables.company_id);
      },
    },
  });

  const deleteMemberMutation = useCompanyMembersDeleteCompanyUserApiV1CompanyUserCompanyIdUserId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSettled: (_response, _error, variables) => {
        void invalidateRelatedCompanyQueries(variables.company_id);
      },
    },
  });

  const addMember = useCallback(
    async ({ companyId, email, fullName, imageUrl, role, spec }: AddCompanyMemberOptions) => {
      const response = await addMemberMutation.mutateAsync({
        company_id: companyId,
        data: {
          email,
          role,
          spec,
        },
      });

      const [createdMember] = response.data;
      if (createdMember) {
        updateCompanyDetailCache(companyId, (company) => {
          const currentMembers = company.members ?? [];
          const nextMembers = currentMembers.some((member) => member.id === createdMember.id)
            ? currentMembers
            : [
                ...currentMembers,
                {
                  id: createdMember.id,
                  company_id: createdMember.company_id,
                  user_id: createdMember.user_id,
                  creator_id: createdMember.creator_id,
                  created_at: createdMember.created_at,
                  updated_at: createdMember.updated_at,
                  spec: createdMember.spec ?? spec,
                  email,
                  full_name: fullName,
                  image_url: imageUrl ?? null,
                  role: createdMember.role ?? role,
                },
              ];

          return {
            ...company,
            members: nextMembers,
          };
        });
      }

      return response;
    },
    [addMemberMutation, updateCompanyDetailCache],
  );

  const updateMember = useCallback(
    async ({ companyId, memberId, role, spec }: UpdateCompanyMemberOptions) => {
      const response = await updateMemberMutation.mutateAsync({
        company_id: companyId,
        user_id: memberId,
        data: {
          role,
          spec,
        },
      });

      updateCompanyDetailCache(companyId, (company) => ({
        ...company,
        members:
          company.members?.map((member) =>
            member.id === memberId
              ? {
                  ...member,
                  role: response.data.role ?? role,
                  spec: response.data.spec ?? spec,
                  updated_at: response.data.updated_at ?? member.updated_at,
                }
              : member,
          ) ?? company.members,
      }));

      return response;
    },
    [updateCompanyDetailCache, updateMemberMutation],
  );

  const deleteMember = useCallback(
    async ({ companyId, memberId }: DeleteCompanyMemberOptions) => {
      const response = await deleteMemberMutation.mutateAsync({
        company_id: companyId,
        user_id: memberId,
      });

      updateCompanyDetailCache(companyId, (company) => ({
        ...company,
        members: company.members?.filter((member) => member.id !== memberId) ?? company.members,
      }));

      return response;
    },
    [deleteMemberMutation, updateCompanyDetailCache],
  );

  return {
    addMember,
    updateMember,
    deleteMember,
    isAddingMember: addMemberMutation.isPending,
    isUpdatingMember: updateMemberMutation.isPending,
    isDeletingMember: deleteMemberMutation.isPending,
  };
};
