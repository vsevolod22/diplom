import type { IntegrationProvider, ProjectIntegrationDefinition } from '../types/integration';

type IntegrationExistsById = Record<IntegrationProvider, boolean>;

interface ResolveExpandedIntegrationIdsParams {
  previousExpandedIds: string[];
  previousExistsById: Partial<Record<IntegrationProvider, boolean>>;
  currentExistsById: IntegrationExistsById;
  integrationIds: IntegrationProvider[];
}

interface IntegrationProviderStateLike {
  exists?: boolean;
  isChecking?: boolean;
}

interface KeepIncompleteIntegrationsExpandedParams {
  previousExpandedIds: string[];
  requestedExpandedIds: string[];
  isIntegrationComplete: (integrationId: IntegrationProvider) => boolean;
}

// Проверяет, заполнено ли обязательное initial-value состояние интеграции.
const hasRequiredInitialValue = (value: string | undefined) => Boolean(value?.trim());

// Определяет завершённость интеграции ещё до запроса server state.
export const hasRequiredIntegrationInitialValues = (
  integration: ProjectIntegrationDefinition,
): boolean => {
  return integration.fields
    .filter((field) => field.required !== false)
    .every((field) => hasRequiredInitialValue(integration.initialValues?.[field.name]));
};

export const isProjectIntegrationComplete = (
  integration: ProjectIntegrationDefinition | undefined,
  providerState: IntegrationProviderStateLike | null | undefined,
): boolean => {
  if (!integration) {
    return true;
  }

  if (providerState?.isChecking) {
    return false;
  }

  if (providerState?.exists) {
    return true;
  }

  return hasRequiredIntegrationInitialValues(integration);
};

// Синхронизирует раскрытые секции с изменением состояния подключения интеграций.
export const resolveExpandedIntegrationIds = ({
  previousExpandedIds,
  previousExistsById,
  currentExistsById,
  integrationIds,
}: ResolveExpandedIntegrationIdsParams): string[] => {
  let nextExpandedIds: string[] | null = null;

  const ensureNextExpandedIds = (): string[] => {
    if (nextExpandedIds) {
      return nextExpandedIds;
    }

    nextExpandedIds = [...previousExpandedIds];
    return nextExpandedIds;
  };

  for (const integrationId of integrationIds) {
    const exists = Boolean(currentExistsById[integrationId]);
    const prevExists = previousExistsById[integrationId];
    const isInitialState = prevExists === undefined;
    const hasStateChanged = !isInitialState && prevExists !== exists;

    if (!isInitialState && !hasStateChanged) {
      continue;
    }

    const targetExpandedIds = ensureNextExpandedIds();
    const expandedIndex = targetExpandedIds.indexOf(integrationId);

    if (exists) {
      if (expandedIndex !== -1) {
        targetExpandedIds.splice(expandedIndex, 1);
      }
      continue;
    }

    if (expandedIndex === -1) {
      targetExpandedIds.push(integrationId);
    }
  }

  return nextExpandedIds ?? previousExpandedIds;
};

// Не даёт закрыть секции незавершённых интеграций вручную.
export const keepIncompleteIntegrationsExpanded = ({
  previousExpandedIds,
  requestedExpandedIds,
  isIntegrationComplete,
}: KeepIncompleteIntegrationsExpandedParams): string[] => {
  const closingIds = previousExpandedIds.filter((id) => !requestedExpandedIds.includes(id));
  const blockedIds = closingIds.filter(
    (id): id is IntegrationProvider => !isIntegrationComplete(id as IntegrationProvider),
  );

  if (blockedIds.length === 0) {
    return requestedExpandedIds;
  }

  return Array.from(new Set([...requestedExpandedIds, ...blockedIds]));
};
