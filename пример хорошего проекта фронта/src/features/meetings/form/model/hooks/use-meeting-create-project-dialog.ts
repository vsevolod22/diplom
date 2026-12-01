import { useCallback, useState } from 'react';

import type { MeetingFormController } from '../form/create-meeting-form.control';

interface UseMeetingCreateProjectDialogOptions {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
  /** Повторная загрузка списка проектов после успешного создания нового проекта. */
  refetchProjects?: (() => void) | undefined;
}

export interface UseMeetingCreateProjectDialogResult {
  /** Открывает диалог создания проекта. */
  openCreateProjectDialog: () => void;
  /** Закрывает диалог создания проекта. */
  closeCreateProjectDialog: () => void;
  /** Набор привязок для `CreateProjectDialog`. */
  createProjectDialogProps: {
    /** Текущее состояние открытия диалога. */
    open: boolean;
    /** Переключает состояние открытия диалога. */
    onOpenChange: (open: boolean) => void;
    /** Вызывается после успешного создания проекта. */
    onSuccess: (project: { id: string; title: string }) => void;
  };
}

/**
 * Управляет жизненным циклом диалога создания проекта и синхронизирует результат с RHF-формой встречи.
 */
export const useMeetingCreateProjectDialog = ({
  form,
  refetchProjects,
}: UseMeetingCreateProjectDialogOptions): UseMeetingCreateProjectDialogResult => {
  const { setValue } = form;
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);

  const openCreateProjectDialog = useCallback(() => {
    setIsCreateProjectOpen(true);
  }, []);

  const closeCreateProjectDialog = useCallback(() => {
    setIsCreateProjectOpen(false);
  }, []);

  const handleProjectCreated = useCallback(
    (project: { id: string; title: string }) => {
      refetchProjects?.();
      // После создания проекта сразу подставляем его в форму как выбранный.
      setValue('projectId', project.id);
      setValue('projectTitle', project.title);
    },
    [refetchProjects, setValue],
  );

  return {
    openCreateProjectDialog,
    closeCreateProjectDialog,
    createProjectDialogProps: {
      open: isCreateProjectOpen,
      onOpenChange: setIsCreateProjectOpen,
      onSuccess: handleProjectCreated,
    },
  };
};
