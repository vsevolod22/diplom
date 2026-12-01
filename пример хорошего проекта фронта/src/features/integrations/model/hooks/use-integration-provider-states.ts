import type { CredentialIntegrationProvider } from '../api/use-integration-creds';

import { useIntegrationCreds } from './use-integration-creds';
import type { IntegrationCredsState } from './use-integration-creds';

// Позволяет работать с состояниями провайдеров как с одной картой по id.
export type IntegrationProviderStateByProvider = Record<CredentialIntegrationProvider, IntegrationCredsState>;

// Собирает состояние всех поддерживаемых провайдеров для вкладки интеграций.
export const useIntegrationProviderStates = (): IntegrationProviderStateByProvider => ({
  atlassian: useIntegrationCreds('atlassian'),
  bitrix24: useIntegrationCreds('bitrix24'),
  amo_crm: useIntegrationCreds('amo_crm'),
  trello: useIntegrationCreds('trello'),
  yandex: useIntegrationCreds('yandex'),
});
