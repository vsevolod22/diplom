import { useIsMobile } from '@/shared/hooks';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import { useCallback, useEffect } from 'react';

interface UseCreateProjectDialogLifecycleParams {
  modal: boolean;
  open: boolean;
  createdProject: ProjectDTO | undefined;
  createdProjectId: string | null;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (project: { id: string; title: string }) => void;
  onProjectCreated?: (project: ProjectDTO) => void;
  resetDialogState: () => void;
  setCreatedProjectId: (id: string | null) => void;
  startProjectCreation: () => boolean;
}

export const useCreateProjectDialogLifecycle = ({
  modal,
  open,
  createdProject,
  createdProjectId,
  onOpenChange,
  onSuccess,
  onProjectCreated,
  resetDialogState,
  setCreatedProjectId,
  startProjectCreation,
}: UseCreateProjectDialogLifecycleParams) => {
  const isMdAndBelow = useIsMobile();

  useEffect(() => {
    if (!createdProject?.id) {
      return;
    }

    onSuccess?.({
      id: createdProject.id,
      title: createdProject.title || '',
    });

    onProjectCreated?.(createdProject);
    resetDialogState();
    onOpenChange(false);
  }, [createdProject, onOpenChange, onProjectCreated, onSuccess, resetDialogState]);

  useEffect(() => {
    if (!open) {
      resetDialogState();
      setCreatedProjectId(null);
    }
  }, [open, resetDialogState, setCreatedProjectId]);

  useEffect(() => {
    if (modal) {
      return;
    }

    const body = document.body;
    const clearPointerBlock = () => {
      if (body.style.pointerEvents === 'none') {
        body.style.pointerEvents = '';
      }
    };

    clearPointerBlock();
    const observer = new MutationObserver(clearPointerBlock);
    observer.observe(body, { attributes: true, attributeFilter: ['style'] });
    return () => observer.disconnect();
  }, [modal, open]);

  const handleDrawerOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        resetDialogState();
        setCreatedProjectId(null);
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange, resetDialogState, setCreatedProjectId],
  );

  const handleFinishFlow = useCallback(() => {
    if (!createdProjectId) {
      startProjectCreation();
      return;
    }
    resetDialogState();
    onOpenChange(false);
  }, [createdProjectId, onOpenChange, resetDialogState, startProjectCreation]);

  return {
    isMdAndBelow,
    handleDrawerOpenChange,
    handleFinishFlow,
  };
};
