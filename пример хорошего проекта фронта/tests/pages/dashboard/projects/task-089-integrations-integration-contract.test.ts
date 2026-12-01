import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-089 integrations integration contracts on key pages', () => {
  it('create project dialog keeps explicit integrations step wiring', () => {
    const createProjectDialog = readSource(
      'src/features/projects/modules/create-project/CreateProjectDialog.tsx',
    );
    const createProjectDialogSteps = readSource(
      'src/features/projects/modules/create-project/ProjectInfoForm.tsx',
    );

    expect(createProjectDialog.source).toContain("from './model/types/create-project-dialog.types';");
    expect(createProjectDialog.source).toContain("setCurrentStep('integrations');");
    expect(createProjectDialog.source).toContain(
      "import { CreateProjectDialogSteps } from './ProjectInfoForm';",
    );
    expect(createProjectDialogSteps.source).toContain(
      "import { ProjectIntegrationsTab } from '@/features/integrations';",
    );
    expect(createProjectDialogSteps.source).toContain("currentStep === 'integrations'");
    expect(createProjectDialogSteps.source).toContain(
      "<ProjectIntegrationsTab projectId={createdProjectId ?? 'new-project'} />",
    );
    expect(createProjectDialog.source).toContain("onIntegrationsBack={() => setCurrentStep('members')}");
    expect(createProjectDialogSteps.source).toContain('onNext={onFinishFlow}');
  });

  it('project settings dialog keeps integrations tab and role propagation contracts', () => {
    const settingsDialog = readSource('src/features/projects/modules/settings/ProjectSettingsDialog.tsx');
    const settingsDialogContent = readSource('src/features/projects/modules/settings/ProjectAboutTab.tsx');

    expect(settingsDialog.source).toContain("from './model/types/project-settings-dialog.types';");
    expect(settingsDialog.source).toContain("id: 'integrations',");
    expect(settingsDialog.source).toContain("onClick: () => handleTabChange('integrations'),");
    expect(settingsDialog.source).toContain(
      "import { ProjectSettingsDialogContent } from './ProjectAboutTab';",
    );
    expect(settingsDialogContent.source).toContain(
      "import { ProjectIntegrationsTab } from '@/features/integrations';",
    );
    expect(settingsDialogContent.source).toContain("activeTab === 'integrations' && (");
    expect(settingsDialogContent.source).toContain('<ProjectIntegrationsTab');
    expect(settingsDialogContent.source).toContain('projectId={projectId}');
    expect(settingsDialogContent.source).toContain(
      "currentUserRole={hasElevatedSettingsAccess ? 'admin' : effectiveRole}",
    );
  });

  it('integrations tab keeps post-S1/S2 boundary and decomposition invariants', () => {
    const integrationsTab = readSource('src/features/integrations/modules/ProjectIntegrationsTab.tsx');

    expect(integrationsTab.source).toContain(
      "import { useIntegrationsCurrentUserRole } from '../model/auth-boundary';",
    );
    expect(integrationsTab.source).toContain(
      "import { IntegrationsProjectInfoHeader } from '../model/project-boundary';",
    );
    expect(integrationsTab.source).toContain(
      "import { getProjectIntegrations } from '../model/constants/project-integrations';",
    );
    expect(integrationsTab.source).toContain("from '../model/modules/project-integrations-tab-state';");
    expect(integrationsTab.source).toContain('resolveExpandedIntegrationIds');
    expect(integrationsTab.source).toContain('keepIncompleteIntegrationsExpanded');
    expect(integrationsTab.source).toContain('isProjectIntegrationComplete');
    expect(integrationsTab.source).toContain("const isReadOnly = resolvedRole === 'user';");
    expect(integrationsTab.source).toContain(
      'const integrations = useMemo(() => getProjectIntegrations(projectId, t), [projectId, t]);',
    );
    expect(integrationsTab.source).toContain("atlassian: useIntegrationCreds('atlassian')");
    expect(integrationsTab.source).toContain("yandex: useIntegrationCreds('yandex')");
    expect(integrationsTab.source).toContain('<IntegrationsProjectInfoHeader');
    expect(integrationsTab.source).toContain('<Accordion');
    expect(integrationsTab.source).toContain('<IntegrationRow');
  });

  it('integrations api and hook keep save/delete/exists/refetch contracts', () => {
    const apiHook = readSource('src/features/integrations/model/api/use-integration-creds.ts');
    const credsHook = readSource('src/features/integrations/model/hooks/use-integration-creds.ts');

    expect(apiHook.source).toContain("from '@/shared/api/kubb';");
    expect(apiHook.source).toContain('getApiV1CredProviderExistsQueryKey');
    expect(apiHook.source).toContain('getApiV1CredProviderExistsQueryOptions');
    expect(apiHook.source).toContain('const queryKey = getApiV1CredProviderExistsQueryKey({');
    expect(apiHook.source).toContain('const generatedOptions = getApiV1CredProviderExistsQueryOptions(');
    expect(apiHook.source).toContain('url: `/api/v1/cred/${encodeURIComponent(provider)}/`,');
    expect(apiHook.source).toContain("import { formatIntegrationAuthErrorMessage } from '../auth-boundary';");
    expect(apiHook.source).toContain("toast.success(t('integrations.toasts.saved'));");
    expect(apiHook.source).toContain('if (status === 400) {');
    expect(apiHook.source).toContain('} else if (status === 401 || status === 403) {');
    expect(apiHook.source).toContain('} else if (status === 429) {');

    expect(credsHook.source).toContain('const ok = await saveApi.saveCreds(existsQuery.exists, values);');
    expect(credsHook.source).toContain('if (ok) {');
    expect(credsHook.source).toContain('await existsQuery.refetch();');
    expect(credsHook.source).toContain('const ok = await saveApi.deleteCreds();');
  });

  it('integration row keeps setup/edit/disconnect orchestration contracts', () => {
    const integrationRow = readSource('src/features/integrations/ui/IntegrationRow.tsx');

    expect(integrationRow.source).toContain(
      "from '@/features/integrations/model/form/project-integrations-form.control';",
    );
    expect(integrationRow.source).toContain('const { resolver, defaultValues } = useMemo(');
    expect(integrationRow.source).toContain(
      'createIntegrationFormConfig(definition.fields, definition.initialValues)',
    );
    expect(integrationRow.source).toContain("mode: 'onChange',");
    expect(integrationRow.source).toContain('defaultValues,');
    expect(integrationRow.source).toContain('const success = await providerState.saveCreds(values);');
    expect(integrationRow.source).toContain('const success = await providerState.deleteCreds();');
    expect(integrationRow.source).toContain('setIsEditing(!providerState.exists);');
    expect(integrationRow.source).toContain('const isConnected = providerState?.exists === true;');
    expect(integrationRow.source).toContain("t('integrations.actions.disconnect'");
  });
});
