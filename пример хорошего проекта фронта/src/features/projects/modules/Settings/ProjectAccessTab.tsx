import { useListCompanyUsers } from '@/features/company';
import { type Participant, type ParticipantSuggestion, ParticipantsManager } from '@/features/participants';
import { InfoAlert } from '@/shared/ui';
import { getUserRoleLabel } from '@/shared/utils/roles';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ProjectAccessPendingDeleteDialog } from '../DeleteProject/ConfirmDeleteDialog';
import { useAddProjectUsers } from '../../model/api/use-add-project-users';
import { useDeleteProjectUser } from '../../model/api/use-delete-project-user';
import { useProjectUsers } from '../../model/api/use-project-users';
import {
  mapProjectMembersToParticipants,
  resolvePendingDeleteDisplayName,
} from '../../model/utils/project-access-participants';
import { useTranslation } from 'react-i18next';
import { buildParticipantSuggestions, toProjectMembers } from '../../model/utils/project-members';
import { ProjectQueryError } from '../../ui/ProjectQueryError';
import type { ProjectAccessPendingDelete } from './types/settings.types';

interface ProjectAccessTabProps {
  projectId: string;
  creatorId?: string | null;
}
import { useProjectAccessPermissions } from '../../model/hooks/use-project-access-permissions';

export const ProjectAccessTab = ({ projectId, creatorId }: ProjectAccessTabProps) => {
  const { t } = useTranslation(['project', 'participants']);

  const {
    users: projectUsers,
    isLoading: isLoadingMembers,
    isError: isProjectUsersError,
    errorMessage: projectUsersErrorMessage,
    refetch: refetchProjectUsers,
  } = useProjectUsers(projectId);

  const normalizedProjectUsers = useMemo(() => toProjectMembers(projectUsers), [projectUsers]);

  const {
    canManageParticipants,
    companyId,
    currentProjectRole,
    isCurrentUserCreator,
    isRemoveDisabled,
    userId,
  } = useProjectAccessPermissions({
    creatorId,
    projectMembers: normalizedProjectUsers,
  });

  const {
    users: companyUsers,
    isError: isCompanyUsersError,
    errorMessage: companyUsersErrorMessage,
    refetch: refetchCompanyUsers,
  } = useListCompanyUsers(companyId);

  const { addProjectUsers, isPending: isAddingUsers } = useAddProjectUsers();

  const { deleteProjectUserAsync, isPending: isDeletingUser } = useDeleteProjectUser();

  const [pendingDelete, setPendingDelete] = useState<ProjectAccessPendingDelete | null>(null);
  const [pendingRemoveParticipantId, setPendingRemoveParticipantId] = useState<string | null>(null);
  const lastPendingDeleteRef = useRef<typeof pendingDelete>(null);
  const participantsErrorMessage = projectUsersErrorMessage ?? companyUsersErrorMessage;

  const apiUsers = useMemo(() => toProjectMembers(companyUsers), [companyUsers]);
  const fallbackName = t('participants:fallback_name');
  const invitedRoleLabel = t('project:access.invited_role');
  const participants: Participant[] = useMemo(
    () =>
      mapProjectMembersToParticipants(
        normalizedProjectUsers,
        fallbackName,
        getUserRoleLabel,
        invitedRoleLabel,
      ),
    [fallbackName, invitedRoleLabel, normalizedProjectUsers],
  );
  const columnsConfig = useMemo(
    () => ({
      position: { label: t('participants:columns.position') },
      role: { label: t('participants:columns.role') },
    }),
    [t],
  );

  const { suggestionPool } = useMemo(
    () => buildParticipantSuggestions(apiUsers, fallbackName),
    [apiUsers, fallbackName],
  );

  const handleSearchParticipants = useCallback(
    (_query: string) => {
      return suggestionPool;
    },
    [suggestionPool],
  );

  const handleAddParticipant = useCallback(
    (candidate: ParticipantSuggestion) => {
      addProjectUsers(projectId, [candidate.id]);
    },
    [addProjectUsers, projectId],
  );

  const handleRemoveParticipant = useCallback(
    (id: string) => {
      const participant = participants.find((item) => item.id === id);
      if (!participant) {
        return;
      }

      if (isRemoveDisabled(participant)) {
        return;
      }

      const displayName = participant.name ?? participant.email ?? t('project:access.unknown_participant');
      setPendingRemoveParticipantId(id);
      setPendingDelete({ id, displayName });
    },
    [isRemoveDisabled, participants, t],
  );

  const clearPendingDelete = useCallback(() => {
    setPendingDelete(null);

    if (!isDeletingUser) {
      setPendingRemoveParticipantId(null);
    }
  }, [isDeletingUser]);

  const confirmRemoveParticipant = useCallback(async () => {
    if (!pendingDelete) {
      return;
    }

    const removingParticipantId = pendingDelete.id;
    setPendingDelete(null);

    try {
      await toast.promise(deleteProjectUserAsync(projectId, removingParticipantId), {
        loading: t('project:access.messages.remove_loading'),
        success: t('project:access.messages.remove_success'),
        error: (error) => {
          console.error(t('project:access.messages.remove_error'), error);
          if (error && typeof error === 'object' && 'detail' in error) {
            const detail = (error as { detail?: unknown }).detail;
            if (typeof detail === 'string') {
              return detail;
            }
          }
          if (error instanceof Error && error.message) {
            return error.message;
          }
          return t('project:access.messages.remove_error');
        },
      });
    } finally {
      setPendingRemoveParticipantId((currentPendingId) =>
        currentPendingId === removingParticipantId ? null : currentPendingId,
      );
    }
  }, [deleteProjectUserAsync, pendingDelete, projectId, t]);

  useEffect(() => {
    if (pendingDelete) {
      lastPendingDeleteRef.current = pendingDelete;
    }
  }, [pendingDelete]);

  const isInitialLoading = isLoadingMembers && participants.length === 0;

  const pendingDeleteDisplayName = resolvePendingDeleteDisplayName(
    pendingDelete,
    lastPendingDeleteRef.current,
    t('project:access.unknown_participant'),
  );

  return (
    <div className="flex h-full min-h-0 w-full max-w-[780px] flex-col gap-5">
      <InfoAlert text={t('project:access.info')} />
      {participantsErrorMessage ? (
        <ProjectQueryError
          message={participantsErrorMessage}
          onRetry={() => {
            if (isProjectUsersError) {
              void refetchProjectUsers();
            }
            if (isCompanyUsersError) {
              void refetchCompanyUsers();
            }
          }}
          retryLabel={t('actions.retry', { defaultValue: 'Повторить' })}
        />
      ) : null}
      <ParticipantsManager
        className="min-h-0 w-full flex-1"
        title={t('project:access.title')}
        participants={participants}
        columnsConfig={columnsConfig}
        isLoading={isInitialLoading}
        toolbar={
          currentProjectRole === 'user' && !isCurrentUserCreator
            ? {
                kind: 'hidden',
              }
            : {
                kind: 'visible',
                currentUserId: userId,
                isLoading: isLoadingMembers,
                isAdding: isAddingUsers,
                searchPlaceholder: t('participants:search_placeholder'),
                onSearch: handleSearchParticipants,
                onAddParticipant: handleAddParticipant,
              }
        }
        removal={
          canManageParticipants
            ? {
                kind: 'enabled',
                onRemoveParticipant: handleRemoveParticipant,
                isRemoveDisabled,
                pendingParticipantId: pendingRemoveParticipantId,
              }
            : {
                kind: 'disabled',
              }
        }
      />
      <ProjectAccessPendingDeleteDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open: boolean) => {
          if (!open) {
            clearPendingDelete();
          }
        }}
        onConfirm={confirmRemoveParticipant}
        onCancel={clearPendingDelete}
        title={t('project:access.confirm.title', { name: pendingDeleteDisplayName })}
        yesLabel={t('project:access.confirm.yes')}
        noLabel={t('project:access.confirm.no')}
      />
    </div>
  );
};
