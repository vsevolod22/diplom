import type { ProjectDTO } from '@/shared/api/kubb/types';
import { mapProjectsToRecordingOptions, type ProjectRecordingOption } from '@/shared/utils';
import { useMemo } from 'react';
import type { ProjectDetailsView } from './use-project-details-data';

export const useProjectRecordingOptions = (
  projectsList: ProjectDTO[],
  project: ProjectDetailsView | null,
): ProjectRecordingOption[] => {
  return useMemo((): ProjectRecordingOption[] => {
    const options = mapProjectsToRecordingOptions(projectsList);

    if (project?.id && !options.some((option) => option.id === project.id)) {
      options.unshift({ id: project.id, title: project.title ?? null });
    }

    return options;
  }, [project?.id, project?.title, projectsList]);
};
