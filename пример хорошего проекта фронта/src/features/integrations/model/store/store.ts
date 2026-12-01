import { create } from 'zustand';

import type { IntegrationProvider } from '../types/integration';
import {
  keepIncompleteIntegrationsExpanded,
  resolveExpandedIntegrationIds,
} from '../utils/project-integrations-accordion';

interface SyncExpandedIdsParams {
  currentExistsById: Record<IntegrationProvider, boolean>;
  integrationIds: IntegrationProvider[];
}

interface SetRequestedExpandedIdsParams {
  requestedExpandedIds: string[];
  isIntegrationComplete: (integrationId: IntegrationProvider) => boolean;
}

// Хранит только client-only flow state вкладки интеграций.
export interface ProjectIntegrationsFlowState {
  expandedIds: string[];
  previousExistsById: Partial<Record<IntegrationProvider, boolean>>;
  syncExpandedIds: (params: SyncExpandedIdsParams) => void;
  setRequestedExpandedIds: (params: SetRequestedExpandedIdsParams) => void;
  closeIntegration: (integrationId: IntegrationProvider) => void;
  reset: () => void;
}

const initialState: Pick<ProjectIntegrationsFlowState, 'expandedIds' | 'previousExistsById'> = {
  expandedIds: [],
  previousExistsById: {},
};

// Управляет раскрытием accordion и не дублирует server state провайдеров.
export const useProjectIntegrationsStore = create<ProjectIntegrationsFlowState>((set) => ({
  ...initialState,
  syncExpandedIds: ({ currentExistsById, integrationIds }) => {
    set((state) => {
      const hasExistsChanged = integrationIds.some(
        (integrationId) =>
          Boolean(state.previousExistsById[integrationId]) !== Boolean(currentExistsById[integrationId]),
      );

      if (!hasExistsChanged) {
        return state;
      }

      return {
        expandedIds: resolveExpandedIntegrationIds({
          previousExpandedIds: state.expandedIds,
          previousExistsById: state.previousExistsById,
          currentExistsById,
          integrationIds,
        }),
        previousExistsById: currentExistsById,
      };
    });
  },
  setRequestedExpandedIds: ({ requestedExpandedIds, isIntegrationComplete }) => {
    set((state) => ({
      expandedIds: keepIncompleteIntegrationsExpanded({
        previousExpandedIds: state.expandedIds,
        requestedExpandedIds,
        isIntegrationComplete,
      }),
    }));
  },
  closeIntegration: (integrationId) => {
    // Закрывает секцию после успешного сохранения или удаления интеграции.
    set((state) => ({
      expandedIds: state.expandedIds.filter((id) => id !== integrationId),
    }));
  },
  reset: () => {
    // Используется feature entry component при mount/unmount вкладки.
    set(initialState);
  },
}));
