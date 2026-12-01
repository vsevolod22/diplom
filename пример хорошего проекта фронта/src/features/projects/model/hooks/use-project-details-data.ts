import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useGetProject } from '../api/use-get-project';
import type { ProjectDetailsView, ProjectMeetingsSortBy, ProjectMeetingsSortDir } from '../types/project-details';
import { useProjectMeetingsQuery } from './use-project-meetings-query';
import { mapProjectToDetailsView } from '../utils/project-details-view';

export type { ProjectDetailsView, ProjectMeetingsSortBy, ProjectMeetingsSortDir };

interface UseProjectDetailsDataOptions {
  sortBy?: ProjectMeetingsSortBy;
  sortDir?: ProjectMeetingsSortDir;
  limit?: number;
}

/**
 * Загружает проект и связанные встречи, а затем подготавливает данные для страницы деталей проекта.
 */
export const useProjectDetailsData = (projectId?: string, options: UseProjectDetailsDataOptions = {}) => {
  const { t, i18n } = useTranslation('project');
  const {
    project: apiProject,
    isLoading: isProjectLoading,
    isError: isProjectError,
    errorMessage: projectErrorMessage,
    refetch: refetchProject,
  } = useGetProject(projectId);
  const sortBy = options.sortBy ?? 'start_datetime';
  const sortDir = options.sortDir ?? 'desc';
  const limit = options.limit ?? 10;

  const {
    meetings: projectMeetings,
    isMeetingsLoading,
    isMeetingsRefreshing,
    isMeetingsError,
    meetingsErrorMessage,
    refetchMeetings,
    hasNextMeetingsPage,
    isFetchingNextMeetingsPage,
    fetchNextMeetingsPage,
  } = useProjectMeetingsQuery(projectId, {
    sortBy,
    sortDir,
    limit,
  });

  const project: ProjectDetailsView | null = useMemo(() => {
    if (!apiProject) {
      return null;
    }

    return mapProjectToDetailsView({
      project: apiProject,
      meetings: projectMeetings,
      language: i18n.language,
      fallbackTitle: t('details.fallback.title'),
      fallbackDescription: t('details.fallback.description'),
    });
  }, [apiProject, i18n.language, projectMeetings, t]);

  return {
    project,
    apiProject,
    isProjectLoading,
    isProjectError,
    projectErrorMessage,
    refetchProject,
    isMeetingsLoading,
    isMeetingsRefreshing,
    isMeetingsError,
    meetingsErrorMessage,
    refetchMeetings,
    hasNextMeetingsPage,
    isFetchingNextMeetingsPage,
    fetchNextMeetingsPage,
  };
};
