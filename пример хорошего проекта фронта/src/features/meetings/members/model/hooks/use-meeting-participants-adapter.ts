import { useCurrentUser } from '@/features/auth';
import { useListCompanyUsers } from '@/features/company';
import type { Participant, ParticipantSuggestion } from '@/features/participants';
import { isProjectUsersQueryKey, projectQueryKeys, useProjectUsers } from '@/features/projects';
import {
  useMeetingMembersAddUsersToMeetingApiV1MeetingUserMeetingIdAddUsers,
  useMeetingMembersDeleteMeetingUserApiV1MeetingUserMeetingIdUserId,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import { queryClient } from '@/shared/api/query-client';
import { useCallback, useMemo } from 'react';
import {
  mapCompanyUserToSuggestion,
  mapProjectUserToParticipant,
} from '../mappers/meeting-participants-mappers';
import {
  buildMeetingParticipantSearchSuggestions,
  createMeetingParticipantsPredicate,
  createMeetingQueriesPredicate,
  hasMeetingParticipantWithId,
  isMeetingParticipantRemovalDisabled,
  resolveCanManageMeetingParticipants,
  resolveMeetingGlobalElevatedAccess,
  tagMeetingParticipantsWithSource,
} from '../modules/meeting-participants-state';
import { useMeetingParticipants } from './use-meeting-participants';

const buildAddMeetingParticipantsBody = (userId: string): string[] => {
  //! WARNING: Временный обход. Фактический обработчик add-users пока принимает
  //! WARNING: верхнеуровневый список идентификаторов, а не MeetingUserCreateDTO из схемы.
  return [userId];
};

export const useMeetingParticipantsAdapter = (
  meetingId: string,
  projectId?: string | null,
  companyId?: string | null,
  enabled = true,
) => {
  const { user } = useCurrentUser();
  const {
    currentUserId,
    currentParticipant,
    error: participantsError,
    isLoading: isParticipantsLoading,
    participants: meetingParticipants,
  } = useMeetingParticipants(meetingId, enabled);
  const resolvedCompanyId = companyId ?? user?.company_id ?? null;
  const userRole = user?.role ?? null;
  const {
    users: projectUsers = [],
    isLoading: isProjectUsersLoading,
    isError: isProjectUsersError,
  } = useProjectUsers(projectId ?? undefined, undefined, enabled);
  const { users: companyUsers = [], isLoading: isCompanyUsersLoading } = useListCompanyUsers(
    resolvedCompanyId,
    enabled,
  );
  const addMutation =
    useMeetingMembersAddUsersToMeetingApiV1MeetingUserMeetingIdAddUsers(kubbAuthHookClientOptions);
  const deleteMutation =
    useMeetingMembersDeleteMeetingUserApiV1MeetingUserMeetingIdUserId(kubbAuthHookClientOptions);

  const projectParticipants = useMemo(() => {
    if (!projectId || !Array.isArray(projectUsers)) {
      return [];
    }

    return projectUsers
      .map((member, index) => mapProjectUserToParticipant(member, index))
      .filter((participant): participant is Participant => Boolean(participant));
  }, [projectId, projectUsers]);

  const protectedProjectUserIds = useMemo(
    () =>
      new Set(
        projectParticipants
          .filter((participant) => participant.isInvited !== true)
          .map((participant) => participant.id),
      ),
    [projectParticipants],
  );

  const participants = useMemo(
    () => tagMeetingParticipantsWithSource(meetingParticipants),
    [meetingParticipants],
  );

  const hasProjectGuard = Boolean(projectId);
  const isProjectUsersReady = hasProjectGuard && !isProjectUsersLoading && !isProjectUsersError;
  const hasGlobalElevatedAccess = resolveMeetingGlobalElevatedAccess({
    meetingScopedHasElevatedAccess: false,
    meetingScopedIsCreator: currentParticipant?.isCreator === true,
    meetingScopedRole: currentParticipant?.roleKey ?? currentParticipant?.role ?? null,
    userRole,
  });
  const canManageParticipants = resolveCanManageMeetingParticipants({
    currentMeetingParticipantRole: currentParticipant?.role ?? null,
    currentMeetingParticipantRoleKey: currentParticipant?.roleKey ?? null,
    currentMeetingParticipantIsCreator: currentParticipant?.isCreator === true,
    hasGlobalElevatedAccess,
  });

  const invalidateParticipants = useCallback(async () => {
    const participantsPredicate = createMeetingParticipantsPredicate(meetingId);
    await queryClient.invalidateQueries({ predicate: participantsPredicate });
  }, [meetingId]);

  const invalidateRelatedQueries = useCallback(async () => {
    const meetingPredicate = createMeetingQueriesPredicate(meetingId);
    const normalizedProjectId = typeof projectId === 'string' && projectId.trim() ? projectId.trim() : null;

    const invalidations = [queryClient.invalidateQueries({ predicate: meetingPredicate })];

    if (normalizedProjectId) {
      invalidations.push(
        queryClient.invalidateQueries({
          predicate: (query) => isProjectUsersQueryKey(query.queryKey, normalizedProjectId),
        }),
      );
      invalidations.push(
        queryClient.invalidateQueries({
          queryKey: projectQueryKeys.detail(normalizedProjectId),
        }),
      );
    }

    await Promise.all(invalidations);
  }, [meetingId, projectId]);

  const searchParticipants = useCallback(
    (query: string) => {
      if (hasProjectGuard && !isProjectUsersReady) {
        return [];
      }

      return buildMeetingParticipantSearchSuggestions({
        query,
        companyUsers: Array.isArray(companyUsers) ? companyUsers : [],
        protectedProjectUserIds,
        participants,
        mapCompanyUserToSuggestion,
      });
    },
    [companyUsers, hasProjectGuard, isProjectUsersReady, participants, protectedProjectUserIds],
  );

  const addParticipant = useCallback(
    async (candidate: ParticipantSuggestion) => {
      if (
        protectedProjectUserIds.has(candidate.id) ||
        hasMeetingParticipantWithId(participants, candidate.id)
      ) {
        return false;
      }

      await addMutation.mutateAsync({
        meeting_id: meetingId,
        data: buildAddMeetingParticipantsBody(candidate.id),
      });
      await invalidateParticipants();
      return true;
    },
    [addMutation, invalidateParticipants, meetingId, participants, protectedProjectUserIds],
  );

  const removeParticipant = useCallback(
    async (userId: string) => {
      const participant = participants.find((item) => item.id === userId);

      if (!participant || isMeetingParticipantRemovalDisabled(participant, canManageParticipants)) {
        return false;
      }

      await deleteMutation.mutateAsync({
        meeting_id: meetingId,
        user_id: userId,
      });
      await invalidateParticipants();
      return true;
    },
    [canManageParticipants, deleteMutation, invalidateParticipants, meetingId, participants],
  );

  return {
    participants,
    currentUserId,
    isLoading: isParticipantsLoading || isProjectUsersLoading || isCompanyUsersLoading,
    isAdding: addMutation.isPending,
    isDeleting: deleteMutation.isPending,
    error: participantsError ?? addMutation.error ?? deleteMutation.error ?? null,
    canManageParticipants,
    searchParticipants,
    addParticipant,
    removeParticipant,
    invalidateRelatedQueries,
    isRemoveDisabled: (participant: Participant) =>
      isMeetingParticipantRemovalDisabled(participant, canManageParticipants),
  };
};
