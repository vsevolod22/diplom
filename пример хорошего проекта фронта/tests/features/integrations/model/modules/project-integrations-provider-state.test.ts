import type { IntegrationProvider } from '@/features/integrations/model/constants/integration-providers';
import {
  buildIntegrationExistsById,
  createIntegrationProviderById,
  hasAnyIntegrationChecking,
  resolveIntegrationProviderState,
  type IntegrationProviderStateByProvider,
  type IntegrationProviderStateLike,
} from '@/features/integrations/model/modules/project-integrations-provider-state';

interface ProviderState extends IntegrationProviderStateLike {
  label: string;
}

const createProviderStateByProvider = (
  overrides: Partial<Record<IntegrationProvider, Partial<ProviderState>>> = {},
): IntegrationProviderStateByProvider<ProviderState> => ({
  atlassian: { exists: false, isChecking: false, label: 'atlassian', ...overrides.atlassian },
  bitrix24: { exists: false, isChecking: false, label: 'bitrix24', ...overrides.bitrix24 },
  amo_crm: { exists: false, isChecking: false, label: 'amo_crm', ...overrides.amo_crm },
  trello: { exists: false, isChecking: false, label: 'trello', ...overrides.trello },
  yandex: { exists: false, isChecking: false, label: 'yandex', ...overrides.yandex },
});

describe('project-integrations-provider-state helpers', () => {
  it('builds integrationId -> provider map from provider configs', () => {
    const providerByIntegrationId = createIntegrationProviderById([
      { id: 'atlassian' },
      { id: 'yandex' },
      { id: 'trello' },
    ]);

    expect(providerByIntegrationId).toEqual({
      atlassian: 'atlassian',
      yandex: 'yandex',
      trello: 'trello',
    });
  });

  it('resolves provider state by integration id and returns null for unknown ids', () => {
    const providerStateByProvider = createProviderStateByProvider({
      atlassian: { exists: true, label: 'jira' },
    });
    const providerByIntegrationId = createIntegrationProviderById([
      { id: 'atlassian' },
      { id: 'yandex' },
    ]);

    expect(
      resolveIntegrationProviderState({
        integrationId: 'atlassian',
        providerByIntegrationId,
        providerStateByProvider,
      }),
    ).toEqual({
      exists: true,
      isChecking: false,
      label: 'jira',
    });

    expect(
      resolveIntegrationProviderState({
        integrationId: 'unknown',
        providerByIntegrationId,
        providerStateByProvider,
      }),
    ).toBeNull();
  });

  it('detects when at least one provider is in checking state', () => {
    const withChecking = createProviderStateByProvider({
      yandex: { isChecking: true },
    });
    const withoutChecking = createProviderStateByProvider();

    expect(hasAnyIntegrationChecking(withChecking)).toBe(true);
    expect(hasAnyIntegrationChecking(withoutChecking)).toBe(false);
  });

  it('builds exists map for visible integrations', () => {
    const providerStateByProvider = createProviderStateByProvider({
      atlassian: { exists: true },
      yandex: { exists: false },
    });
    const providerByIntegrationId = createIntegrationProviderById([
      { id: 'atlassian' },
      { id: 'yandex' },
    ]);
    const getProviderState = (integrationId: string) =>
      resolveIntegrationProviderState({
        integrationId,
        providerByIntegrationId,
        providerStateByProvider,
      });

    const existsById = buildIntegrationExistsById(['atlassian', 'yandex', 'missing'], getProviderState);

    expect(existsById).toEqual({
      atlassian: true,
      yandex: false,
      missing: false,
    });
  });
});
