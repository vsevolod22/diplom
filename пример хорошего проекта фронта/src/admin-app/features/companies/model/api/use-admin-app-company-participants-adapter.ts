import { useCallback, useMemo } from 'react';
import { useAdminCurrentUser } from '../../../auth/model/api/use-admin-current-user';
import { hasAdminRouteAccess } from '../../../auth/model/guards/has-admin-route-access';
import {
  useAdminAppAddCompanyParticipantMutation,
  useAdminAppAddCompanyParticipantsManyMutation,
  useAdminAppRemoveCompanyParticipantMutation,
} from './company-participants.mutations';
import {
  useAdminAppCompanyParticipantsQuery,
  useAdminAppParticipantSuggestionsQuery,
} from './company-participants.queries';
import type { AllRolesEnumKey } from '@/shared/api/kubb/types';
import type {
  AdminParticipant,
  AdminParticipantSuggestion,
} from '../../../../shared/ui/admin-participants.types';
import {
  isValidCompanyParticipantEmail,
  normalizeCompanyParticipantString,
} from '../utils/company-participants';
import { companyUserCreateDTOSchema } from '@/shared/api/kubb/zod';
import type { CompanyUserCreateDTO } from '@/shared/api/kubb/types';

const ADMIN_COMPANY_DEFAULT_PARTICIPANT_ROLE: AllRolesEnumKey = 'user';

export const useAdminAppCompanyParticipantsAdapter = (companyId: string | null, enabled = true) => {
  const { user } = useAdminCurrentUser();
  const currentUserId = normalizeCompanyParticipantString(user?.id) ?? null;
  const canManageParticipants = hasAdminRouteAccess(user ?? null);
  const participantsQuery = useAdminAppCompanyParticipantsQuery(companyId, enabled);
  const participants = participantsQuery.participants;
  const addMutation = useAdminAppAddCompanyParticipantMutation(companyId);
  const addManyMutation = useAdminAppAddCompanyParticipantsManyMutation(companyId);
  const removeMutation = useAdminAppRemoveCompanyParticipantMutation(companyId);
  const { searchParticipantSuggestions } = useAdminAppParticipantSuggestionsQuery();

  const existingParticipantIds = useMemo(
    () => new Set(participants.map((participant) => participant.id)),
    [participants],
  );
  const existingParticipantEmails = useMemo(
    () =>
      new Set(
        participants
          .map((participant) => normalizeCompanyParticipantString(participant.email)?.toLowerCase())
          .filter((email): email is string => Boolean(email)),
      ),
    [participants],
  );
  const removableUserIdByParticipantId = useMemo(() => {
    const map = new Map<string, string>();

    for (const [index, member] of participantsQuery.members.entries()) {
      const participantId = participants[index]?.id;
      const userId = normalizeCompanyParticipantString(member.user_id);

      if (participantId && userId) {
        map.set(participantId, userId);
      }
    }

    return map;
  }, [participants, participantsQuery.members]);

  const searchParticipants = useCallback(
    async (query: string): Promise<AdminParticipantSuggestion[]> => {
      return searchParticipantSuggestions({
        canManageParticipants,
        existingParticipantEmails,
        existingParticipantIds,
        query,
      });
    },
    [canManageParticipants, existingParticipantEmails, existingParticipantIds, searchParticipantSuggestions],
  );

  const addParticipant = useCallback(
    async (candidate: AdminParticipantSuggestion) => {
      if (!companyId || !canManageParticipants) {
        return;
      }

      const email = normalizeCompanyParticipantString(candidate.email)?.toLowerCase();

      if (!email || !isValidCompanyParticipantEmail(email) || existingParticipantEmails.has(email)) {
        return;
      }

      await addMutation.addParticipantAsync({
        email,
        role: ADMIN_COMPANY_DEFAULT_PARTICIPANT_ROLE,
      });
    },
    [addMutation, canManageParticipants, companyId, existingParticipantEmails],
  );

  const addParticipantByEmailAndRole = useCallback(
    async ({ email, role }: { email: string; role: AllRolesEnumKey }) => {
      if (!companyId || !canManageParticipants) {
        return;
      }

      const normalizedEmail = normalizeCompanyParticipantString(email)?.toLowerCase();

      if (
        !normalizedEmail ||
        !isValidCompanyParticipantEmail(normalizedEmail) ||
        existingParticipantEmails.has(normalizedEmail)
      ) {
        return;
      }

      await addMutation.addParticipantAsync({
        email: normalizedEmail,
        role,
      });
    },
    [addMutation, canManageParticipants, companyId, existingParticipantEmails],
  );

  const importParticipants = useCallback(
    async (candidateParticipants: CompanyUserCreateDTO[]) => {
      if (!companyId || !canManageParticipants) {
        return { importedCount: 0, skippedCount: candidateParticipants.length };
      }

      const seenEmails = new Set(existingParticipantEmails);
      const participantsToImport = candidateParticipants
        .map((participant) => {
          const normalizedEmail = normalizeCompanyParticipantString(participant.email)?.toLowerCase();

          if (
            !normalizedEmail ||
            !isValidCompanyParticipantEmail(normalizedEmail) ||
            seenEmails.has(normalizedEmail)
          ) {
            return null;
          }

          seenEmails.add(normalizedEmail);

          return companyUserCreateDTOSchema.parse({
            email: normalizedEmail,
            spec: normalizeCompanyParticipantString(participant.spec) ?? undefined,
            role: participant.role ?? undefined,
            is_admin: participant.is_admin ?? undefined,
            admin: participant.admin ?? undefined,
          });
        })
        .filter((participant): participant is CompanyUserCreateDTO => Boolean(participant));

      if (participantsToImport.length === 0) {
        return { importedCount: 0, skippedCount: candidateParticipants.length };
      }

      await addManyMutation.addParticipantsAsync(participantsToImport);

      return {
        importedCount: participantsToImport.length,
        skippedCount: candidateParticipants.length - participantsToImport.length,
      };
    },
    [addManyMutation, canManageParticipants, companyId, existingParticipantEmails],
  );

  const removeParticipant = useCallback(
    async (participantId: string) => {
      if (!companyId || !canManageParticipants) {
        return;
      }

      const userId = removableUserIdByParticipantId.get(participantId);

      if (!userId || (currentUserId && userId === currentUserId)) {
        return;
      }

      await removeMutation.removeParticipantAsync(userId);
    },
    [canManageParticipants, companyId, currentUserId, removeMutation, removableUserIdByParticipantId],
  );

  const isRemoveDisabled = useCallback(
    (participant: AdminParticipant) => {
      if (!canManageParticipants) {
        return true;
      }

      const userId = removableUserIdByParticipantId.get(participant.id);

      if (!userId) {
        return true;
      }

      return currentUserId ? userId === currentUserId : false;
    },
    [canManageParticipants, currentUserId, removableUserIdByParticipantId],
  );

  return {
    user,
    participants,
    currentUserId,
    isLoading: participantsQuery.isLoading,
    isAdding: addMutation.isPending,
    isImporting: addManyMutation.isPending,
    isDeleting: removeMutation.isPending,
    errorMessage:
      participantsQuery.errorMessage ??
      addMutation.errorMessage ??
      addManyMutation.errorMessage ??
      removeMutation.errorMessage,
    canManageParticipants,
    searchParticipants,
    addParticipant,
    addParticipantByEmailAndRole,
    importParticipants,
    removeParticipant,
    isRemoveDisabled,
  };
};
