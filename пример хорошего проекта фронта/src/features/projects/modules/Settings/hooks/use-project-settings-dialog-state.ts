import { useCallback, useEffect, useRef } from 'react';

import { useProjectSettingsDeleteFlow } from './use-project-settings-delete-flow';
import { useProjectSettingsDialogFlowStore } from '../store/use-project-settings-dialog-flow-store';
import { useProjectSettingsUnsavedGuard } from './use-project-settings-unsaved-guard';
import type { ProjectAboutTabHandle, UseProjectSettingsDialogStateParams } from '../types/settings.types';

/**
 * Управляет вкладками, delete-flow и защитой от потери несохранённых изменений в настройках проекта.
 */
export const useProjectSettingsDialogState = ({
  defaultTab,
  open,
  projectId,
  onOpenChange,
  deleteProject,
  onDeleteSuccess,
}: UseProjectSettingsDialogStateParams) => {
  const isAboutTabSaving = useProjectSettingsDialogFlowStore((state) => state.isAboutTabSaving);
  const activeTab = useProjectSettingsDialogFlowStore((state) => state.activeTab);
  const setActiveTab = useProjectSettingsDialogFlowStore((state) => state.setActiveTab);
  const resetTabs = useProjectSettingsDialogFlowStore((state) => state.resetTabs);
  const setIsAboutTabSaving = useProjectSettingsDialogFlowStore((state) => state.setAboutTabSaving);
  const resetAll = useProjectSettingsDialogFlowStore((state) => state.resetAll);
  const aboutTabRef = useRef<ProjectAboutTabHandle | null>(null);

  const closeDialog = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  useEffect(() => {
    if (open) {
      resetTabs(defaultTab);
    }
  }, [defaultTab, open, resetTabs]);

  const {
    hasUnsavedChanges,
    setHasUnsavedChanges,
    isUnsavedDialogOpen,
    requestClose,
    handleTabChange,
    handleUnsavedSave,
    handleUnsavedDiscard,
  } = useProjectSettingsUnsavedGuard({
    activeTab,
    setActiveTab,
    onCloseDialog: closeDialog,
    aboutTabRef,
  });

  const {
    isDeleteDialogOpen,
    isDeletePending,
    isDeleteResultOpen,
    deleteResultType,
    setIsDeleteDialogOpen,
    setIsDeleteResultOpen,
    handleDeleteClick,
    handleConfirmDelete,
    handleDeleteResultAccept,
  } = useProjectSettingsDeleteFlow({
    projectId,
    deleteProject,
    onCloseDialog: closeDialog,
    onDeleteSuccess,
  });

  const resetState = useCallback(() => {
    resetAll(defaultTab);
  }, [defaultTab, resetAll]);

  useEffect(() => {
    if (!open) {
      resetState();
    }
  }, [open, resetState]);

  const handleDialogOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        onOpenChange(true);
        return;
      }
      requestClose();
    },
    [onOpenChange, requestClose],
  );

  const handleSaveClick = useCallback(() => {
    void aboutTabRef.current?.submit();
  }, []);

  return {
    activeTab,
    setActiveTab,
    isDeleteDialogOpen,
    isDeletePending,
    setIsDeleteDialogOpen,
    isDeleteResultOpen,
    setIsDeleteResultOpen,
    deleteResultType,
    isAboutTabSaving,
    setIsAboutTabSaving,
    hasUnsavedChanges,
    setHasUnsavedChanges,
    isUnsavedDialogOpen,
    aboutTabRef,
    handleDeleteClick,
    handleConfirmDelete,
    handleDeleteResultAccept,
    handleDialogOpenChange,
    handleTabChange,
    handleSaveClick,
    handleUnsavedSave,
    handleUnsavedDiscard,
  };
};
