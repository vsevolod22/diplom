import { useCallback, useMemo } from 'react';
import { useWatch } from 'react-hook-form';

import { useListProjects } from '@/features/projects';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import type { MeetingFormController } from '../form/create-meeting-form.control';
import type { MeetingProjectOption } from '../types/meeting-project-option';
import {
  resolveSelectedMeetingProjectId,
  toMeetingFormProjectOptions,
} from '../utils/meeting-form-entities-state';

interface UseMeetingProjectFieldOptions {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
}

export interface UseMeetingProjectFieldResult {
  /** Нормализованные опции проектов для селекта. */
  projectOptions: MeetingProjectOption[];
  /** Состояние загрузки списка проектов. */
  isProjectsLoading: boolean;
  /** Выбранный `projectId` в нормализованном формате. */
  selectedProjectId: string | null;
  /** DTO выбранного проекта, если найден в списке. */
  selectedProject: ProjectDTO | undefined;
  /** Повторная загрузка списка проектов (например, после создания проекта). */
  refetchProjects: (() => void) | undefined;
  /** Обновляет производное поле `projectTitle` после выбора проекта. */
  handleProjectSelect: (project?: MeetingProjectOption) => void;
}

/**
 * Инкапсулирует работу с полем проекта:
 * загрузка проектов, отслеживание выбранного id и синхронизация `projectTitle`.
 */
export const useMeetingProjectField = ({
  form,
}: UseMeetingProjectFieldOptions): UseMeetingProjectFieldResult => {
  const { control, getValues, setValue } = form;

  const { projects = [], isLoading: isProjectsLoading, refetch: refetchProjects } = useListProjects();

  const watchedProjectId = useWatch({
    control,
    name: 'projectId',
    defaultValue: getValues('projectId'),
  });

  const projectOptions = useMemo(() => toMeetingFormProjectOptions(projects), [projects]);
  const selectedProjectId = useMemo(
    () => resolveSelectedMeetingProjectId(watchedProjectId),
    [watchedProjectId],
  );
  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId),
    [projects, selectedProjectId],
  );

  const handleProjectSelect = useCallback(
    (project?: MeetingProjectOption) => {
      setValue('projectTitle', project?.title ?? '');
    },
    [setValue],
  );

  return {
    projectOptions,
    isProjectsLoading,
    selectedProjectId,
    selectedProject,
    refetchProjects,
    handleProjectSelect,
  };
};
