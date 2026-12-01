import { ProjectCard, ProjectCardSkeleton, type Project } from '@/features/projects';
import { cn } from '@/shared/utils';
import { Plus } from 'lucide-react';
import { PROJECT_CARD_SKELETON_KEYS } from '../model/constants/main-page.constants';

interface DashboardProjectsSectionProps {
  isLoading: boolean;
  projects: Project[];
  onProjectClick: (projectId: string) => void;
  onEditProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onCreateProject: () => void;
  title: string;
  emptyCta: string;
}

export const DashboardProjectsSection = ({
  isLoading,
  projects,
  onProjectClick,
  onEditProject,
  onDeleteProject,
  onCreateProject,
  title,
  emptyCta,
}: DashboardProjectsSectionProps) => (
  <div className="flex w-full flex-col gap-5 lg:gap-7">
    <h2 className="font-inter text-2xl font-semibold leading-8 text-text-tertiary md:text-3xl">{title}</h2>
    <div className="flex gap-4 overflow-x-auto pb-2 2xl:grid 2xl:grid-cols-4 2xl:gap-5">
      {isLoading ? (
        PROJECT_CARD_SKELETON_KEYS.map((key) => <ProjectCardSkeleton key={key} />)
      ) : projects.length > 0 ? (
        projects.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            onClick={() => onProjectClick(project.id)}
            onEdit={() => onEditProject(project.id)}
            onDelete={() => onDeleteProject(project.id)}
          />
        ))
      ) : (
        <button
          type="button"
          onClick={onCreateProject}
          className={cn(
            'h-40 w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border border-border bg-fill-secondary transition-colors hover:bg-fill-tertiary',
            'flex md:w-60 max-md:mb-4 max-md:min-w-80 max-md:shrink-0',
          )}
        >
          <Plus className="size-6" />
          <span className="font-medium">{emptyCta}</span>
        </button>
      )}
    </div>
  </div>
);
