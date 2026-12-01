import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentUser } from '@/features/auth';
import { Accordion } from '@/shared/ui/Accordion/Accordion';

import { getProjectIntegrations } from '../model/constants/project-integrations';
import { useIntegrationProviderStates } from '../model/hooks/use-integration-provider-states';
import { useYandexCalendarIntegration } from '../model/hooks/use-yandex-calendar-integration';
import type { CredentialIntegrationProvider, IntegrationProvider } from '../model/types/integration';
import { isProjectIntegrationComplete } from '../model/utils/project-integrations-accordion';
import { IntegrationRow } from '../ui/IntegrationRow';
import { YandexCalendarIntegrationRow } from '../ui/YandexCalendarIntegrationRow';
import { useProjectIntegrationsStore } from '../model/store/store';

export interface ProjectIntegrationsTabProps {
  projectId: string;
  currentUserRole?: string | null;
}

const isCredentialIntegrationProvider = (
  provider: IntegrationProvider,
): provider is CredentialIntegrationProvider => provider !== 'yandex_calendar';

/**
 * Показывает список интеграций проекта и управляет раскрытием незавершённых подключений.
 * @returns JSX вкладки интеграций с accordion и состояниями провайдеров.
 */
export const ProjectIntegrationsTab = ({ projectId, currentUserRole }: ProjectIntegrationsTabProps) => {
  const { t } = useTranslation('project');
  const { user } = useCurrentUser();
  const isReadOnly = (currentUserRole ?? user?.role ?? null) === 'user';

  const expandedIds = useProjectIntegrationsStore((state) => state.expandedIds);
  const syncExpandedIds = useProjectIntegrationsStore((state) => state.syncExpandedIds);
  const setRequestedExpandedIds = useProjectIntegrationsStore((state) => state.setRequestedExpandedIds);
  const closeIntegration = useProjectIntegrationsStore((state) => state.closeIntegration);
  const resetFlow = useProjectIntegrationsStore((state) => state.reset);

  const integrations = useMemo(() => getProjectIntegrations(projectId), [projectId]);
  const providerStateByProvider = useIntegrationProviderStates();
  const yandexCalendarIntegration = useYandexCalendarIntegration();
  const isAnyChecking =
    yandexCalendarIntegration.isChecking ||
    Object.values(providerStateByProvider).some((providerState) => providerState.isChecking);

  const integrationIds = useMemo(() => integrations.map((integration) => integration.id), [integrations]);
  const integrationById = useMemo(
    () => new Map(integrations.map((integration) => [integration.id, integration])),
    [integrations],
  );

  const currentExistsById = useMemo(
    () =>
      integrationIds.reduce<Record<IntegrationProvider, boolean>>(
        (acc, integrationId) => {
          acc[integrationId] =
            integrationId === 'yandex_calendar'
              ? yandexCalendarIntegration.isConnected
              : Boolean(providerStateByProvider[integrationId]?.exists);
          return acc;
        },
        {} as Record<IntegrationProvider, boolean>,
      ),
    [integrationIds, providerStateByProvider, yandexCalendarIntegration.isConnected],
  );

  useEffect(() => {
    syncExpandedIds({
      currentExistsById,
      integrationIds,
    });
  }, [currentExistsById, integrationIds, syncExpandedIds]);

  useEffect(() => {
    resetFlow();

    return () => {
      resetFlow();
    };
  }, [resetFlow]);

  const isIntegrationComplete = (integrationId: IntegrationProvider) =>
    isProjectIntegrationComplete(
      integrationById.get(integrationId),
      integrationId === 'yandex_calendar'
        ? {
            exists: yandexCalendarIntegration.isConnected,
            isChecking: yandexCalendarIntegration.isChecking,
          }
        : providerStateByProvider[integrationId],
    );

  return (
    <div className="flex flex-col gap-6">
      {isAnyChecking ? (
        <p className="text-sm text-text-secondary">
          {t('integrations.status.checking', { defaultValue: 'Проверяем подключение...' })}
        </p>
      ) : null}
      <Accordion
        type="multiple"
        value={expandedIds}
        onValueChange={(requestedExpandedIds) => {
          setRequestedExpandedIds({
            requestedExpandedIds,
            isIntegrationComplete,
          });
        }}
        className="flex flex-col gap-4"
      >
        {integrations.map((integration) => {
          if (integration.id === 'yandex_calendar') {
            return (
              <YandexCalendarIntegrationRow
                key={integration.id}
                definition={integration}
                integration={yandexCalendarIntegration}
                readOnly={isReadOnly}
                onSaved={() => closeIntegration(integration.id)}
              />
            );
          }

          if (!isCredentialIntegrationProvider(integration.id)) {
            return null;
          }

          return (
            <IntegrationRow
              key={integration.id}
              definition={integration}
              providerState={providerStateByProvider[integration.id]}
              readOnly={isReadOnly}
              onSaved={() => closeIntegration(integration.id)}
            />
          );
        })}
      </Accordion>
    </div>
  );
};
