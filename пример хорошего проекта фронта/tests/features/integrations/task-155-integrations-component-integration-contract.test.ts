import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-155 integrations component integration contracts', () => {
  it('keeps create-project and settings entrypoints wired to integrations tab contracts', () => {
    const createProjectDialog = readSource(
      'src/features/projects/modules/create-project/CreateProjectDialog.tsx',
    );
    const createProjectDialogSteps = readSource(
      'src/features/projects/modules/create-project/ProjectInfoForm.tsx',
    );
    const settingsDialog = readSource('src/features/projects/modules/settings/ProjectSettingsDialog.tsx');
    const settingsDialogContent = readSource('src/features/projects/modules/settings/ProjectAboutTab.tsx');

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
    expect(createProjectDialogSteps.source).toContain('onBack={onIntegrationsBack}');
    expect(createProjectDialogSteps.source).toContain('onNext={onFinishFlow}');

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

  it('keeps integrations tab orchestrated via boundary facades and extracted S2 modules', () => {
    const integrationsTab = readSource('src/features/integrations/modules/ProjectIntegrationsTab.tsx');

    expect(integrationsTab.source).toContain(
      "import { useIntegrationsCurrentUserRole } from '../model/auth-boundary';",
    );
    expect(integrationsTab.source).toContain(
      "import { IntegrationsProjectInfoHeader } from '../model/project-boundary';",
    );
    expect(integrationsTab.source).toContain("from '../model/modules/project-integrations-tab-state';");
    expect(integrationsTab.source).toContain("from '../model/modules/project-integrations-provider-state';");
    expect(integrationsTab.source).toContain(
      "import { ProjectIntegrationsSkeletonList } from '../ui/ProjectIntegrationsSkeletonList';",
    );
    expect(integrationsTab.source).toContain('resolveExpandedIntegrationIds({');
    expect(integrationsTab.source).toContain('keepIncompleteIntegrationsExpanded({');
    expect(integrationsTab.source).toContain('isProjectIntegrationComplete(');
    expect(integrationsTab.source).toContain('createIntegrationProviderById(INTEGRATION_PROVIDERS)');
    expect(integrationsTab.source).toContain('resolveIntegrationProviderState({');
    expect(integrationsTab.source).toContain('buildIntegrationExistsById(integrationIds, getProviderState)');
    expect(integrationsTab.source).toContain("atlassian: useIntegrationCreds('atlassian')");
    expect(integrationsTab.source).toContain("yandex: useIntegrationCreds('yandex')");
  });

  it('keeps integration row delegated to extracted form/row-state contracts', () => {
    const integrationRow = readSource('src/features/integrations/ui/IntegrationRow.tsx');
    const integrationRowFields = readSource('src/features/integrations/ui/IntegrationRowFields.tsx');
    const integrationRowActions = readSource('src/features/integrations/ui/IntegrationRowActions.tsx');

    expect(integrationRow.source).toContain(
      "from '@/features/integrations/model/form/project-integrations-form.control';",
    );
    expect(integrationRow.source).toContain(
      "from '@/features/integrations/model/modules/integration-row-state';",
    );
    expect(integrationRow.source).toContain("from '@/features/integrations/model/ui-types';");
    expect(integrationRow.source).toContain(
      'createIntegrationFormConfig(definition.fields, definition.initialValues)',
    );
    expect(integrationRow.source).toContain('resolveIntegrationPrimaryLabel({');
    expect(integrationRow.source).toContain('isIntegrationPrimaryActionDisabled({');
    expect(integrationRow.source).toContain('isIntegrationDeleteActionDisabled({');
    expect(integrationRow.source).toContain('<IntegrationRowFields');
    expect(integrationRow.source).toContain('<IntegrationRowActions');
    expect(integrationRow.source).toContain('const success = await providerState.saveCreds(values);');
    expect(integrationRow.source).toContain('const success = await providerState.deleteCreds();');
    expect(integrationRow.source).toContain('setIsEditing(!providerState.exists);');
    expect(integrationRow.source).toContain(
      "t('integrations.actions.disconnect', { defaultValue: 'Отключить' })",
    );

    expect(integrationRowFields.source).toContain('type={resolveIntegrationInputType(field)}');
    expect(integrationRowActions.source).toContain('{disconnectLabel}');
  });

  it('keeps boundary adapters and facades from TASK-153 as the only cross-feature bridges', () => {
    const authBoundary = readSource('src/features/integrations/model/auth-boundary.ts');
    const projectBoundary = readSource('src/features/integrations/model/project-boundary.ts');
    const publicIndex = readSource('src/features/integrations/index.ts');

    expect(authBoundary.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(authBoundary.source).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(authBoundary.source).toContain('return formatErrorMessage(detail as IntegrationAuthErrorDetail);');
    expect(authBoundary.source).toContain('const { user } = useCurrentUser();');
    expect(authBoundary.source).toContain('return user?.role ?? null;');

    expect(projectBoundary.source).toContain("import { cn } from '@/shared/utils';");
    expect(projectBoundary.source).toContain("import { useTranslation } from 'react-i18next';");
    expect(projectBoundary.source).toContain('export interface IntegrationsProjectInfoHeaderProps {');
    expect(projectBoundary.source).toContain("const resolvedTitle = title ?? t('form.info_title');");
    expect(projectBoundary.source).not.toContain("from '@/features/projects'");
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/integrations/model/adapters/integrations-auth-error.auth-adapter.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/integrations/model/adapters/integrations-current-user-role.auth-adapter.ts')),
    ).toBe(false);

    expect(publicIndex.source).toContain(
      "export { ProjectIntegrationsTab } from './modules/ProjectIntegrationsTab';",
    );
  });

  it('keeps exists/save/delete API lifecycle and post-success refetch contracts', () => {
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
    expect(credsHook.source).toContain('const ok = await saveApi.deleteCreds();');
    expect(credsHook.source).toContain('await existsQuery.refetch();');
  });
});
