import {
  getProjectCreatedAtTimestamp,
  transformProjectToCard,
  useDeleteProject,
  useListProjects,
  type Project,
} from '@/features/projects';
import { mapProjectsToRecordingOptions } from '@/shared/utils';
import { useCallback, useMemo } from 'react';
import { PROJECTS_PREVIEW_LIMIT } from './constants/main-page.constants';
import type { MainRecordingProjectOption } from './types/main-page.types';

export const useMainProjects = () => {
  const { projects, isLoading: projectsLoading, refetch } = useListProjects({
    status: 'active',
  });
  
  const { deleteProjectAsync } = useDeleteProject();

  const displayProjects = useMemo(
    (): Project[] =>
      [...projects]
        .sort((left, right) => getProjectCreatedAtTimestamp(right) - getProjectCreatedAtTimestamp(left))
        .slice(0, PROJECTS_PREVIEW_LIMIT)
        .map((project) => transformProjectToCard(project, { emptyDateLabel: '-' })),
    [projects],
  );

  const recordingProjectOptions = useMemo(
    (): MainRecordingProjectOption[] => mapProjectsToRecordingOptions(projects),
    [projects],
  );

  const handleDeleteProject = useCallback(
    async (projectId: string): Promise<void> => {
      try {
        await deleteProjectAsync(projectId);
      } finally {
        await refetch?.();
      }
    },
    [deleteProjectAsync, refetch],
  );

  const refetchProjects = useCallback((): void => {
    void refetch?.();
  }, [refetch]);

  return {
    displayProjects,
    projectsLoading,
    recordingProjectOptions,
    handleDeleteProject,
    refetchProjects,
  };
};
