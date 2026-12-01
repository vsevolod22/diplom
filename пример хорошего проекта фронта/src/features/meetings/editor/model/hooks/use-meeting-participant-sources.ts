import { useMemo } from 'react';

import { useCurrentUser } from '@/features/auth';
import { useListCompanyUsers } from '@/features/company';
import {
  buildSuggestionsFromMembers,
  resolveMemberId,
  type ParticipantMember,
  type ParticipantSuggestion,
} from '@/features/participants';
import { useProjectUsers } from '@/features/projects';
import type { ProjectDTO } from '@/shared/api/kubb/types';

interface UseMeetingParticipantSourcesOptions {
  selectedProjectId: string | null;
  selectedProject: ProjectDTO | undefined;
  fallbackParticipantName: string;
}

export interface UseMeetingParticipantSourcesResult {
  currentUserId: string | null;
  projectMembers: ParticipantMember[];
  suggestionPool: ParticipantSuggestion[];
  suggestionSourcesById: Map<string, ParticipantMember>;
  isProjectUsersLoading: boolean;
  isCompanyUsersLoading: boolean;
}

/**
 * Собирает источники данных для блока участников редактора встречи.
 */
export const useMeetingParticipantSources = ({
  selectedProjectId,
  selectedProject,
  fallbackParticipantName,
}: UseMeetingParticipantSourcesOptions): UseMeetingParticipantSourcesResult => {
  const { user } = useCurrentUser();

  const { users: projectUsers = [], isLoading: isProjectUsersLoading } = useProjectUsers(
    selectedProjectId ?? undefined,
    undefined,
    true,
  );

  const companyId = selectedProject?.company_id ?? null;
  const { users: companyUsers = [], isLoading: isCompanyUsersLoading } = useListCompanyUsers(
    companyId,
    true,
  );

  const suggestionPool = useMemo(
    () =>
      buildSuggestionsFromMembers(companyUsers).map((suggestion) => ({
        ...suggestion,
        name: suggestion.name ?? fallbackParticipantName,
      })),
    [companyUsers, fallbackParticipantName],
  );

  const suggestionSourcesById = useMemo(() => {
    const nextSourcesById = new Map<string, ParticipantMember>();

    companyUsers.forEach((member) => {
      nextSourcesById.set(resolveMemberId(member), member);
    });

    return nextSourcesById;
  }, [companyUsers]);

  const projectMembers = useMemo<ParticipantMember[]>(() => {
    if (!selectedProjectId) {
      return [];
    }

    if (projectUsers.length > 0) {
      return projectUsers;
    }

    return selectedProject?.members ?? [];
  }, [projectUsers, selectedProject, selectedProjectId]);

  return {
    currentUserId: user?.id ?? null,
    projectMembers,
    suggestionPool,
    suggestionSourcesById,
    isProjectUsersLoading,
    isCompanyUsersLoading,
  };
};
