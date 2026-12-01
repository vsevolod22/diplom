import { useEffect } from 'react';

import { useProjectDetailsFlowStore } from '../store/use-project-details-flow-store';

export const useProjectDetailsFlow = () => {
  const sortBy = useProjectDetailsFlowStore((state) => state.sortBy);
  const sortDir = useProjectDetailsFlowStore((state) => state.sortDir);
  const isSettingsOpen = useProjectDetailsFlowStore((state) => state.isSettingsOpen);
  const settingsDefaultTab = useProjectDetailsFlowStore((state) => state.settingsDefaultTab);
  const isCreateProjectDialogOpen = useProjectDetailsFlowStore((state) => state.isCreateProjectDialogOpen);
  const isAskAiOpen = useProjectDetailsFlowStore((state) => state.isAskAiOpen);
  const isRedirectingAfterDelete = useProjectDetailsFlowStore((state) => state.isRedirectingAfterDelete);
  const activeHighlightScopes = useProjectDetailsFlowStore((state) => state.activeHighlightScopes);
  const setSortBy = useProjectDetailsFlowStore((state) => state.setSortBy);
  const setSortDir = useProjectDetailsFlowStore((state) => state.setSortDir);
  const openSettings = useProjectDetailsFlowStore((state) => state.openSettings);
  const setSettingsOpen = useProjectDetailsFlowStore((state) => state.setSettingsOpen);
  const setCreateProjectDialogOpen = useProjectDetailsFlowStore((state) => state.setCreateProjectDialogOpen);
  const setAskAiOpen = useProjectDetailsFlowStore((state) => state.setAskAiOpen);
  const setRedirectingAfterDelete = useProjectDetailsFlowStore((state) => state.setRedirectingAfterDelete);
  const setActiveHighlightScopes = useProjectDetailsFlowStore((state) => state.setActiveHighlightScopes);
  const resetFlow = useProjectDetailsFlowStore((state) => state.reset);

  useEffect(() => {
    resetFlow();
    return () => resetFlow();
  }, [resetFlow]);

  return {
    sortBy,
    sortDir,
    isSettingsOpen,
    settingsDefaultTab,
    isCreateProjectDialogOpen,
    isAskAiOpen,
    isRedirectingAfterDelete,
    activeHighlightScopes,
    setSortBy,
    setSortDir,
    openSettings,
    setSettingsOpen,
    setCreateProjectDialogOpen,
    setAskAiOpen,
    setRedirectingAfterDelete,
    setActiveHighlightScopes,
  };
};
