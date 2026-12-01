import { useQueryClient } from '@tanstack/react-query';
import {
  authenticationReadUsersApiV1AuthUsersQueryOptions,
  useCompanyMembersGetListCompanyUserApiV1CompanyUserCompanyId,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import type { CompanyMemberDTO, UserPublicDTO } from '@/shared/api/kubb/types';
import { sanitizeAvatar } from '@/shared/utils';
import type {
  AdminParticipant,
  AdminParticipantSuggestion,
} from '../../../../shared/ui/admin-participants.types';
import {
  isValidCompanyParticipantEmail,
  normalizeCompanyParticipantString,
  resolveCompanyParticipantsErrorMessage,
} from '../utils/company-participants';

export const ADMIN_COMPANY_PARTICIPANT_SEARCH_LIMIT = 20;

const resolveAdminCompanyParticipantId = (member: CompanyMemberDTO, index: number): string => {
  return (
    normalizeCompanyParticipantString(member.user_id) ??
    normalizeCompanyParticipantString(member.id) ??
    normalizeCompanyParticipantString(member.email) ??
    `admin-company-member-${index}`
  );
};

const createAdminParticipantFromCompanyMember = (
  member: CompanyMemberDTO,
  index: number,
): AdminParticipant => {
  const role = normalizeCompanyParticipantString(member.role);

  return {
    id: resolveAdminCompanyParticipantId(member, index),
    name: member.full_name ?? member.email ?? null,
    email: member.email ?? null,
    avatar: sanitizeAvatar(member.image_url),
    position: member.spec ?? null,
    role,
    roleKey: role,
    access: null,
    isCreator: member.is_creator === true,
  };
};

const createAdminParticipantSuggestionFromUser = (user: UserPublicDTO): AdminParticipantSuggestion | null => {
  if (user.is_delete === true) {
    return null;
  }

  const userId = normalizeCompanyParticipantString(user.id);
  const email = normalizeCompanyParticipantString(user.email);

  if (!userId && !email) {
    return null;
  }

  return {
    id: userId ?? `user-email-${email}`,
    name: user.full_name ?? email ?? null,
    email: email ?? null,
    avatar: sanitizeAvatar(user.image_url),
  };
};

export const useAdminAppCompanyParticipantsQuery = (companyId: string | null, enabled = true) => {
  const query = useCompanyMembersGetListCompanyUserApiV1CompanyUserCompanyId(
    {
      company_id: companyId ?? '',
      params: {
        include_invited: true,
      },
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: Boolean(companyId && enabled),
        select: (response) => response.data,
      },
    },
  );

  const members = query.data ?? [];
  const participants: AdminParticipant[] = members.map((member, index) =>
    createAdminParticipantFromCompanyMember(member, index),
  );

  return {
    ...query,
    errorMessage: query.isError ? resolveCompanyParticipantsErrorMessage(query.error) : undefined,
    members,
    participants,
  };
};

export const useAdminAppParticipantSuggestionsQuery = () => {
  const queryClient = useQueryClient();

  const searchParticipantSuggestions = async ({
    canManageParticipants,
    existingParticipantEmails,
    existingParticipantIds,
    query,
  }: {
    canManageParticipants: boolean;
    existingParticipantEmails: Set<string>;
    existingParticipantIds: Set<string>;
    query: string;
  }): Promise<AdminParticipantSuggestion[]> => {
    const normalizedQuery = query.trim();

    if (!normalizedQuery || !canManageParticipants) {
      return [];
    }

    let suggestions: AdminParticipantSuggestion[] = [];

    try {
      const response = await queryClient.fetchQuery(
        authenticationReadUsersApiV1AuthUsersQueryOptions(
          {
            params: {
              q: normalizedQuery,
              limit: ADMIN_COMPANY_PARTICIPANT_SEARCH_LIMIT,
              skip: 0,
            },
          },
          kubbAuthClientConfig,
        ),
      );

      suggestions = response.data.data
        .map(createAdminParticipantSuggestionFromUser)
        .filter((suggestion): suggestion is AdminParticipantSuggestion => Boolean(suggestion))
        .filter((suggestion) => !existingParticipantIds.has(suggestion.id))
        .filter((suggestion) => {
          const email = normalizeCompanyParticipantString(suggestion.email)?.toLowerCase();
          return !email || !existingParticipantEmails.has(email);
        });
    } catch {
      suggestions = [];
    }

    const normalizedQueryEmail = normalizedQuery.toLowerCase();

    if (
      isValidCompanyParticipantEmail(normalizedQueryEmail) &&
      !existingParticipantEmails.has(normalizedQueryEmail) &&
      !suggestions.some(
        (suggestion) =>
          normalizeCompanyParticipantString(suggestion.email)?.toLowerCase() === normalizedQueryEmail,
      )
    ) {
      suggestions = [
        {
          id: `email:${normalizedQueryEmail}`,
          name: normalizedQuery,
          email: normalizedQueryEmail,
          avatar: null,
        },
        ...suggestions,
      ];
    }

    return suggestions.slice(0, ADMIN_COMPANY_PARTICIPANT_SEARCH_LIMIT);
  };

  return {
    searchParticipantSuggestions,
  };
};
