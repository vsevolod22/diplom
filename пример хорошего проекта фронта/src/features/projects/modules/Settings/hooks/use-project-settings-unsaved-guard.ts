import { useCallback } from 'react';
import type { RefObject } from 'react';

import type { ProjectAboutTabHandle, SettingsTab } from '../types/settings.types';
import { useProjectSettingsDialogFlowStore } from '../store/use-project-settings-dialog-flow-store';

interface UseProjectSettingsUnsavedGuardParams {
  activeTab: SettingsTab;
  setActiveTab: (tab: SettingsTab) => void;
  onCloseDialog: () => void;
  aboutTabRef: RefObject<ProjectAboutTabHandle | null>;
}

export const useProjectSettingsUnsavedGuard = ({
  activeTab,
  setActiveTab,
  onCloseDialog,
  aboutTabRef,
}: UseProjectSettingsUnsavedGuardParams) => {
  const hasUnsavedChanges = useProjectSettingsDialogFlowStore((state) => state.hasUnsavedChanges);
  const isUnsavedDialogOpen = useProjectSettingsDialogFlowStore((state) => state.isUnsavedDialogOpen);
  const pendingAction = useProjectSettingsDialogFlowStore((state) => state.pendingAction);
  const setHasUnsavedChanges = useProjectSettingsDialogFlowStore((state) => state.setHasUnsavedChanges);
  const setUnsavedDialogOpen = useProjectSettingsDialogFlowStore((state) => state.setUnsavedDialogOpen);
  const setPendingAction = useProjectSettingsDialogFlowStore((state) => state.setPendingAction);

  const finalizeClose = useCallback(() => {
    setUnsavedDialogOpen(false);
    setPendingAction(null);
    setHasUnsavedChanges(false);
    onCloseDialog();
  }, [onCloseDialog, setHasUnsavedChanges, setPendingAction, setUnsavedDialogOpen]);

  const requestClose = useCallback(() => {
    if (activeTab === 'about' && hasUnsavedChanges) {
      setPendingAction({ type: 'close' });
      setUnsavedDialogOpen(true);
      return;
    }

    finalizeClose();
  }, [activeTab, finalizeClose, hasUnsavedChanges]);

  const handleTabChange = useCallback(
    (nextTab: SettingsTab) => {
      if (nextTab === activeTab) {
        return;
      }

      if (activeTab === 'about' && hasUnsavedChanges) {
        setPendingAction({ type: 'tab', tab: nextTab });
        setUnsavedDialogOpen(true);
        return;
      }

      setActiveTab(nextTab);
    },
    [activeTab, hasUnsavedChanges, setActiveTab, setPendingAction, setUnsavedDialogOpen],
  );

  const runPendingAction = useCallback(() => {
    if (!pendingAction) {
      return;
    }

    if (pendingAction.type === 'close') {
      finalizeClose();
    } else if (pendingAction.type === 'tab') {
      setActiveTab(pendingAction.tab);
    }

    setPendingAction(null);
  }, [finalizeClose, pendingAction, setActiveTab]);

  const handleUnsavedSave = useCallback(async () => {
    if (!aboutTabRef.current) {
      return;
    }

    const didSave = await aboutTabRef.current.submit();
    if (didSave) {
      setUnsavedDialogOpen(false);
      runPendingAction();
    }
  }, [aboutTabRef, runPendingAction, setUnsavedDialogOpen]);

  const handleUnsavedDiscard = useCallback(() => {
    aboutTabRef.current?.resetToLastSaved();
    setHasUnsavedChanges(false);
    setUnsavedDialogOpen(false);
    runPendingAction();
  }, [aboutTabRef, runPendingAction, setHasUnsavedChanges, setUnsavedDialogOpen]);

  return {
    hasUnsavedChanges,
    setHasUnsavedChanges,
    isUnsavedDialogOpen,
    requestClose,
    handleTabChange,
    handleUnsavedSave,
    handleUnsavedDiscard,
  };
};
