export type SettingsTab = 'about' | 'access' | 'integrations';
export type PendingAction = { type: 'close' } | { type: 'tab'; tab: SettingsTab };

export interface ProjectAccessPendingDelete {
  id: string;
  displayName: string;
}

export interface ProjectSettingsNavigationItem {
  id: string;
  label: string;
  onClick: () => void;
}

export interface ProjectAboutTabHandle {
  submit: () => Promise<boolean>;
  resetToLastSaved: () => void;
}

export interface UseProjectSettingsDialogStateParams {
  defaultTab: SettingsTab;
  open: boolean;
  projectId: string;
  onOpenChange: (open: boolean) => void;
  deleteProject: (projectId: string) => Promise<unknown>;
  onDeleteSuccess?: () => void;
}
