import type { ProjectDTO, ProjectStatus } from '@/shared/api/kubb/types';
import { useDebounceValue, useIsMobile } from '@/shared/hooks';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDeleteProject } from '../../model/api/use-delete-project';
import { useListProjects } from '../../model/api/use-list-projects';
import { statusFilterByTab } from '../../model/constants/project-tabs';
import { ProjectQueryError } from '../../ui/ProjectQueryError';
import { ProjectCard } from '../../ui/ProjectCard';
import { ProjectCardSkeleton } from '../../ui/ProjectCardSkeleton';
import { ProjectsHeader } from '../../ui/ProjectsHeader';
import { ProjectsTabs } from '../../ui/ProjectsTabs';
import type { Project, ProjectTab } from '../../model/types';
import { transformProjectToCard } from '../../model/utils/project-card';

const PROJECT_CARD_SKELETON_KEYS = [
  'projects-card-1',
  'projects-card-2',
  'projects-card-3',
  'projects-card-4',
];
const SEARCH_DEBOUNCE_MS = 300;

interface ProjectsSectionProps {
  onAddProject: () => void;
  onProjectClick: (projectId: string) => void;
  onEditProject: (projectId: string, projectName: string) => void;
}

/**
 * Отрисовывает страницу проектов с поиском, вкладками и сеткой карточек.
 */
export const ProjectsSection = ({
  onAddProject,
  onProjectClick,
  onEditProject,
}: ProjectsSectionProps) => {
  const { t } = useTranslation('project');
  const [activeTab, setActiveTab] = useState<ProjectTab>('new');
  const [searchValue, setSearchValue] = useState('');
  const [deletePendingProjectId, setDeletePendingProjectId] = useState<string | null>(null);
  const debouncedSearchValue = useDebounceValue(searchValue, SEARCH_DEBOUNCE_MS);
  const filterType = statusFilterByTab[activeTab];
  const { projects, isLoading, hasResolvedProjects, isError, errorMessage, refetch } = useListProjects({
    q: debouncedSearchValue,
    status: filterType as ProjectStatus,
  });
  const { deleteProjectAsync } = useDeleteProject();
  const uiProjects = useMemo(
    () => projects.map((item: ProjectDTO) => transformProjectToCard(item)),
    [projects],
  );
  const isMobile = useIsMobile();
  const isInitialLoading = isLoading && !hasResolvedProjects;
  const hasProjects = uiProjects.length > 0;
  const showErrorState = isError && !hasProjects;

  const tabs = [
    { value: 'new' as ProjectTab, label: t('tabs.new') },
    { value: 'all' as ProjectTab, label: t('tabs.all') },
    { value: 'archive' as ProjectTab, label: t('tabs.archive') },
  ];

  const retryProjects = () => {
    void refetch();
  };

  const handleDeleteProject = async (projectId: string) => {
    setDeletePendingProjectId(projectId);

    try {
      await deleteProjectAsync(projectId);
      return true;
    } catch {
      const refreshedProjects = (await refetch()).data ?? [];
      return !refreshedProjects.some((project) => project.id === projectId);
    } finally {
      setDeletePendingProjectId((currentPendingProjectId) =>
        currentPendingProjectId === projectId ? null : currentPendingProjectId,
      );
    }
  };

  return (
    <div className="flex w-full flex-col items-end justify-start gap-7 p-5 md:gap-10 md:px-8 md:py-10 lg:px-11">
      <ProjectsHeader
        title={t('header.title')}
        addButtonLabel={t('header.add')}
        searchPlaceholder={t('header.search_placeholder')}
        onAddProject={onAddProject}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
      />
      <div className="flex w-full flex-col items-start justify-start gap-6 md:gap-7">
        <div className="w-full">
          {isMobile ? (
            <Select value={activeTab} onValueChange={(value) => setActiveTab(value as ProjectTab)}>
              <SelectTrigger className="border border-fill-quaternary bg-fill-secondary">
                <SelectValue placeholder={t('tabs.all')} />
              </SelectTrigger>
              <SelectContent>
                {tabs.map((tab) => (
                  <SelectItem key={tab.value} value={tab.value}>
                    {tab.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <ProjectsTabs activeTab={activeTab} onTabChange={setActiveTab} tabs={tabs} />
          )}
        </div>
        {errorMessage && hasProjects ? (
          <ProjectQueryError message={errorMessage} onRetry={retryProjects} retryLabel={t('actions.retry')} />
        ) : null}
        <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-2 md:gap-5 md:px-0 xl:grid-cols-3 2xl:grid-cols-4">
          {isInitialLoading ? (
            PROJECT_CARD_SKELETON_KEYS.map((key) => <ProjectCardSkeleton key={key} />)
          ) : hasProjects ? (
            uiProjects.map((project: Project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onClick={() => onProjectClick(project.id)}
                onEdit={(projectId) => onEditProject(projectId, project.title)}
                onDelete={handleDeleteProject}
                isDeletePending={deletePendingProjectId === project.id}
              />
            ))
          ) : showErrorState ? (
            <div className="col-span-full">
              <ProjectQueryError message={errorMessage} onRetry={retryProjects} retryLabel={t('actions.retry')} />
            </div>
          ) : (
            <div className="col-span-full py-12 text-center">
              <p className="text-text-secondary">{t('empty.no_projects')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
