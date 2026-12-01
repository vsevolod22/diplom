import type { ProjectDTO } from '@/shared/api/kubb/types';

export interface ProjectRecordingOption {
  id: string;
  title: string | null;
}

export const mapProjectsToRecordingOptions = (
  projects: ProjectDTO[],
): ProjectRecordingOption[] =>
  projects
    .filter(
      (project): project is ProjectDTO & { id: string } =>
        typeof project.id === 'string' && project.id.trim() !== '',
    )
    .map((project) => ({
      id: project.id,
      title: project.title ?? null,
    }));
