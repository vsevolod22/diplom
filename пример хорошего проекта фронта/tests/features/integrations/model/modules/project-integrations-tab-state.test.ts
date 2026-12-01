import type { ProjectIntegrationDefinition } from '@/features/integrations/model/types';
import {
  hasRequiredIntegrationInitialValues,
  isProjectIntegrationComplete,
  keepIncompleteIntegrationsExpanded,
  resolveExpandedIntegrationIds,
} from '@/features/integrations/model/modules/project-integrations-tab-state';

const createIntegration = (
  overrides: Partial<ProjectIntegrationDefinition> = {},
): ProjectIntegrationDefinition => ({
  id: 'atlassian',
  title: 'Atlassian',
  description: 'Confluence / Jira',
  fields: [
    { name: 'domain', label: 'Domain', required: true },
    { name: 'api_token', label: 'API Token', required: true },
    { name: 'optional_token', label: 'Optional token', required: false },
  ],
  initialValues: {
    domain: '',
    api_token: '',
    optional_token: '',
  },
  ...overrides,
});

describe('project-integrations-tab-state', () => {
  it('detects required initial values correctly', () => {
    const integration = createIntegration({
      initialValues: {
        domain: ' company.atlassian.net ',
        api_token: ' secret ',
        optional_token: '',
      },
    });

    expect(hasRequiredIntegrationInitialValues(integration)).toBe(true);
  });

  it('marks integration incomplete when required initial value is missing', () => {
    const integration = createIntegration({
      initialValues: {
        domain: 'company.atlassian.net',
        api_token: '   ',
      },
    });

    expect(hasRequiredIntegrationInitialValues(integration)).toBe(false);
  });

  it('treats unknown integration as complete to avoid blocking accordion', () => {
    expect(isProjectIntegrationComplete(undefined, { exists: false, isChecking: false })).toBe(true);
  });

  it('prioritizes provider loading and exists states over initial values', () => {
    const integration = createIntegration({
      initialValues: {
        domain: 'company.atlassian.net',
        api_token: 'secret',
      },
    });

    expect(isProjectIntegrationComplete(integration, { isChecking: true, exists: false })).toBe(false);
    expect(isProjectIntegrationComplete(integration, { isChecking: false, exists: true })).toBe(true);
  });

  it('derives completion from required initial values when provider has no creds yet', () => {
    const completeIntegration = createIntegration({
      initialValues: {
        domain: 'company.atlassian.net',
        api_token: 'secret',
      },
    });
    const incompleteIntegration = createIntegration({
      initialValues: {
        domain: 'company.atlassian.net',
        api_token: '',
      },
    });

    expect(isProjectIntegrationComplete(completeIntegration, { exists: false, isChecking: false })).toBe(true);
    expect(
      isProjectIntegrationComplete(incompleteIntegration, { exists: false, isChecking: false }),
    ).toBe(false);
  });

  it('opens disconnected integrations and closes connected ones on initial sync', () => {
    const nextExpandedIds = resolveExpandedIntegrationIds({
      previousExpandedIds: [],
      previousExistsById: {},
      currentExistsById: {
        atlassian: false,
        yandex: true,
      },
      integrationIds: ['atlassian', 'yandex'],
    });

    expect(nextExpandedIds).toEqual(['atlassian']);
  });

  it('returns previous expanded ids reference when no exists state changed', () => {
    const previousExpandedIds = ['atlassian'];
    const nextExpandedIds = resolveExpandedIntegrationIds({
      previousExpandedIds,
      previousExistsById: {
        atlassian: false,
      },
      currentExistsById: {
        atlassian: false,
      },
      integrationIds: ['atlassian'],
    });

    expect(nextExpandedIds).toBe(previousExpandedIds);
  });

  it('reopens blocked ids when user tries to close incomplete integrations', () => {
    const nextExpandedIds = keepIncompleteIntegrationsExpanded({
      previousExpandedIds: ['atlassian', 'yandex'],
      requestedExpandedIds: ['yandex'],
      isIntegrationComplete: (integrationId) => integrationId !== 'atlassian',
    });

    expect(nextExpandedIds).toEqual(['yandex', 'atlassian']);
  });
});
