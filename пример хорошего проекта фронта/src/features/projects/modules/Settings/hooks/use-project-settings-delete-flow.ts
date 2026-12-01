import { useCallback } from 'react';
import { useProjectSettingsDialogFlowStore } from '../store/use-project-settings-dialog-flow-store';

interface UseProjectSettingsDeleteFlowParams {
  projectId: string;
  deleteProject: (projectId: string) => Promise<unknown>;
  onCloseDialog: () => void;
  onDeleteSuccess?: () => void;
}

export const useProjectSettingsDeleteFlow = ({
  projectId,
  deleteProject,
  onCloseDialog,
  onDeleteSuccess,
}: UseProjectSettingsDeleteFlowParams) => {
  const isDeleteDialogOpen = useProjectSettingsDialogFlowStore((state) => state.isDeleteDialogOpen);
  const isDeletePending = useProjectSettingsDialogFlowStore((state) => state.isDeletePending);
  const isDeleteResultOpen = useProjectSettingsDialogFlowStore((state) => state.isDeleteResultOpen);
  const deleteResultType = useProjectSettingsDialogFlowStore((state) => state.deleteResultType);
  const setDeleteDialogOpen = useProjectSettingsDialogFlowStore((state) => state.setDeleteDialogOpen);
  const setDeletePending = useProjectSettingsDialogFlowStore((state) => state.setDeletePending);
  const setDeleteResultOpen = useProjectSettingsDialogFlowStore((state) => state.setDeleteResultOpen);
  const setDeleteResultType = useProjectSettingsDialogFlowStore((state) => state.setDeleteResultType);

  const handleDeleteClick = useCallback(() => {
    setDeleteDialogOpen(true);
  }, [setDeleteDialogOpen]);

  const handleConfirmDelete = useCallback(async () => {
    setDeletePending(true);

    try {
      await deleteProject(projectId);
      setDeleteDialogOpen(false);

      if (onDeleteSuccess) {
        onCloseDialog();
        onDeleteSuccess();
        return;
      }

      setDeleteResultType('success');
      setDeleteResultOpen(true);
    } catch {
      setDeleteDialogOpen(false);
      setDeleteResultType('error');
      setDeleteResultOpen(true);
    } finally {
      setDeletePending(false);
    }
  }, [
    deleteProject,
    onCloseDialog,
    onDeleteSuccess,
    projectId,
    setDeleteDialogOpen,
    setDeletePending,
    setDeleteResultOpen,
    setDeleteResultType,
  ]);

  const handleDeleteResultAccept = useCallback(() => {
    const shouldFinalizeDelete = deleteResultType === 'success';

    setDeleteResultOpen(false);
    setDeleteResultType(null);

    if (!shouldFinalizeDelete) {
      return;
    }

    onCloseDialog();
    onDeleteSuccess?.();
  }, [deleteResultType, onCloseDialog, onDeleteSuccess, setDeleteResultOpen, setDeleteResultType]);

  return {
    isDeleteDialogOpen,
    isDeletePending,
    isDeleteResultOpen,
    deleteResultType,
    setIsDeleteDialogOpen: setDeleteDialogOpen,
    setIsDeleteResultOpen: setDeleteResultOpen,
    handleDeleteClick,
    handleConfirmDelete,
    handleDeleteResultAccept,
  };
};
