import { create } from 'zustand';

import type {
  ProjectMeetingsSortBy,
  ProjectMeetingsSortDir,
} from '../../../model/hooks/use-project-details-data';
import type { NotificationNavigationHighlightScope } from '@/shared/utils/notification-navigation-highlight';

interface ProjectDetailsFlowState {
  sortBy: ProjectMeetingsSortBy;
  sortDir: ProjectMeetingsSortDir;
  isSettingsOpen: boolean;
  settingsDefaultTab: 'about' | 'access';
  isCreateProjectDialogOpen: boolean;
  isAskAiOpen: boolean;
  isRedirectingAfterDelete: boolean;
  activeHighlightScopes: Set<NotificationNavigationHighlightScope>;
  setSortBy: (value: ProjectMeetingsSortBy) => void;
  setSortDir: (value: ProjectMeetingsSortDir) => void;
  openSettings: (tab: 'about' | 'access') => void;
  setSettingsOpen: (open: boolean) => void;
  setCreateProjectDialogOpen: (open: boolean) => void;
  setAskAiOpen: (open: boolean) => void;
  setRedirectingAfterDelete: (value: boolean) => void;
  setActiveHighlightScopes: (scopes: Set<NotificationNavigationHighlightScope>) => void;
  reset: () => void;
}

const initialState: Pick<
  ProjectDetailsFlowState,
  | 'sortBy'
  | 'sortDir'
  | 'isSettingsOpen'
  | 'settingsDefaultTab'
  | 'isCreateProjectDialogOpen'
  | 'isAskAiOpen'
  | 'isRedirectingAfterDelete'
  | 'activeHighlightScopes'
> = {
  sortBy: 'start_datetime',
  sortDir: 'desc',
  isSettingsOpen: false,
  settingsDefaultTab: 'about',
  isCreateProjectDialogOpen: false,
  isAskAiOpen: false,
  isRedirectingAfterDelete: false,
  activeHighlightScopes: new Set(),
};

export const useProjectDetailsFlowStore = create<ProjectDetailsFlowState>((set) => ({
  ...initialState,
  setSortBy: (sortBy) => set({ sortBy }),
  setSortDir: (sortDir) => set({ sortDir }),
  openSettings: (settingsDefaultTab) => set({ settingsDefaultTab, isSettingsOpen: true }),
  setSettingsOpen: (isSettingsOpen) => set({ isSettingsOpen }),
  setCreateProjectDialogOpen: (isCreateProjectDialogOpen) => set({ isCreateProjectDialogOpen }),
  setAskAiOpen: (isAskAiOpen) => set({ isAskAiOpen }),
  setRedirectingAfterDelete: (isRedirectingAfterDelete) => set({ isRedirectingAfterDelete }),
  setActiveHighlightScopes: (activeHighlightScopes) => set({ activeHighlightScopes }),
  reset: () => set(initialState),
}));
