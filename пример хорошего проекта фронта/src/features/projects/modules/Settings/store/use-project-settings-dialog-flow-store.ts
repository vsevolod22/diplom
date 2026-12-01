import { create } from 'zustand';

import type { DeleteResultType } from '../../DeleteProject/types/delete-project-dialog.types';
import type { PendingAction, SettingsTab } from '../types/settings.types';

interface ProjectSettingsDialogFlowState {
  activeTab: SettingsTab;
  isDeleteDialogOpen: boolean;
  isDeletePending: boolean;
  isDeleteResultOpen: boolean;
  deleteResultType: DeleteResultType;
  isAboutTabSaving: boolean;
  hasUnsavedChanges: boolean;
  isUnsavedDialogOpen: boolean;
  pendingAction: PendingAction | null;
  setActiveTab: (tab: SettingsTab) => void;
  resetTabs: (defaultTab: SettingsTab) => void;
  setDeleteDialogOpen: (open: boolean) => void;
  setDeletePending: (pending: boolean) => void;
  setDeleteResultOpen: (open: boolean) => void;
  setDeleteResultType: (type: DeleteResultType) => void;
  setAboutTabSaving: (saving: boolean) => void;
  setHasUnsavedChanges: (dirty: boolean) => void;
  setUnsavedDialogOpen: (open: boolean) => void;
  setPendingAction: (action: PendingAction | null) => void;
  resetAll: (defaultTab: SettingsTab) => void;
}

const deleteInitial = {
  isDeleteDialogOpen: false,
  isDeletePending: false,
  isDeleteResultOpen: false,
  deleteResultType: null as DeleteResultType,
};

const unsavedInitial = {
  hasUnsavedChanges: false,
  isUnsavedDialogOpen: false,
  pendingAction: null as PendingAction | null,
};

export const useProjectSettingsDialogFlowStore = create<ProjectSettingsDialogFlowState>((set) => ({
  activeTab: 'about',
  ...deleteInitial,
  isAboutTabSaving: false,
  ...unsavedInitial,
  setActiveTab: (activeTab) => set({ activeTab }),
  resetTabs: (defaultTab) => set({ activeTab: defaultTab }),
  setDeleteDialogOpen: (isDeleteDialogOpen) => set({ isDeleteDialogOpen }),
  setDeletePending: (isDeletePending) => set({ isDeletePending }),
  setDeleteResultOpen: (isDeleteResultOpen) => set({ isDeleteResultOpen }),
  setDeleteResultType: (deleteResultType) => set({ deleteResultType }),
  setAboutTabSaving: (isAboutTabSaving) => set({ isAboutTabSaving }),
  setHasUnsavedChanges: (hasUnsavedChanges) => set({ hasUnsavedChanges }),
  setUnsavedDialogOpen: (isUnsavedDialogOpen) => set({ isUnsavedDialogOpen }),
  setPendingAction: (pendingAction) => set({ pendingAction }),
  resetAll: (defaultTab) =>
    set({
      activeTab: defaultTab,
      ...deleteInitial,
      isAboutTabSaving: false,
      ...unsavedInitial,
    }),
}));
