import type { ProjectCreateDTO, ProjectDTO } from '../../../../src/shared/api/kubb/types';
import { createProjectDto, createProjectsFixture } from '../fixtures/project.fixtures';

const cloneProject = (project: ProjectDTO): ProjectDTO => ({
  ...project,
  members: Array.isArray(project.members) ? project.members.map((member) => ({ ...member })) : project.members,
});

let projectsState: ProjectDTO[] = createProjectsFixture();

export const getProjectsScenario = (): ProjectDTO[] => projectsState.map(cloneProject);

export const resetProjectsScenario = () => {
  projectsState = createProjectsFixture();
};

export const addProjectToScenario = (payload: ProjectCreateDTO): ProjectDTO => {
  const nextProject = createProjectDto({
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(projectsState.length + 1).padStart(12, '0')}`,
    title: payload.title ?? 'Новый проект',
    desc: payload.desc ?? '',
    company_id: payload.company_id ?? undefined,
    status: payload.status ?? 'active',
    created_at: '2026-04-25T10:00:00.000Z',
  });

  projectsState = [nextProject, ...projectsState];

  return cloneProject(nextProject);
};

export const deleteProjectFromScenario = (projectId: string): ProjectDTO | null => {
  const existingProject = projectsState.find((project) => project.id === projectId);

  if (!existingProject) {
    return null;
  }

  projectsState = projectsState.filter((project) => project.id !== projectId);

  return cloneProject(existingProject);
};
