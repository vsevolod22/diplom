import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const integrationsRoot = path.resolve(repoRoot, 'src/features/integrations');
const integrationsTabPath = path.resolve(integrationsRoot, 'modules/ProjectIntegrationsTab.tsx');
const integrationsRowPath = path.resolve(integrationsRoot, 'ui/IntegrationRow.tsx');
const providerStateModulePath = path.resolve(
  integrationsRoot,
  'model/modules/project-integrations-provider-state.ts',
);
const rowStateModulePath = path.resolve(integrationsRoot, 'model/modules/integration-row-state.ts');
const skeletonListPath = path.resolve(integrationsRoot, 'ui/ProjectIntegrationsSkeletonList.tsx');
const rowFieldsPath = path.resolve(integrationsRoot, 'ui/IntegrationRowFields.tsx');
const rowActionsPath = path.resolve(integrationsRoot, 'ui/IntegrationRowActions.tsx');
const integrationsUiTypesPath = path.resolve(integrationsRoot, 'model/ui-types.ts');

describe('TASK-154 integrations component internal decomposition contracts', () => {
  it('extracts reusable tab/row state helpers and skeleton UI component', () => {
    expect(fs.existsSync(providerStateModulePath)).toBe(true);
    expect(fs.existsSync(rowStateModulePath)).toBe(true);
    expect(fs.existsSync(skeletonListPath)).toBe(true);
    expect(fs.existsSync(rowFieldsPath)).toBe(true);
    expect(fs.existsSync(rowActionsPath)).toBe(true);
    expect(fs.existsSync(integrationsUiTypesPath)).toBe(true);

    const providerStateSource = fs.readFileSync(providerStateModulePath, 'utf8');
    const rowStateSource = fs.readFileSync(rowStateModulePath, 'utf8');
    const skeletonSource = fs.readFileSync(skeletonListPath, 'utf8');
    const rowFieldsSource = fs.readFileSync(rowFieldsPath, 'utf8');
    const rowActionsSource = fs.readFileSync(rowActionsPath, 'utf8');
    const integrationsUiTypesSource = fs.readFileSync(integrationsUiTypesPath, 'utf8');

    expect(providerStateSource).toContain('export const createIntegrationProviderById');
    expect(providerStateSource).toContain('export const resolveIntegrationProviderState');
    expect(providerStateSource).toContain('export const hasAnyIntegrationChecking');
    expect(providerStateSource).toContain('export const buildIntegrationExistsById');

    expect(rowStateSource).toContain('export const hasIntegrationInitialData');
    expect(rowStateSource).toContain('export const resolveIntegrationInputType');
    expect(rowStateSource).toContain('export const resolveIntegrationPrimaryLabel');
    expect(rowStateSource).toContain('export const isIntegrationPrimaryActionDisabled');
    expect(rowStateSource).toContain('export const isIntegrationDeleteActionDisabled');

    expect(skeletonSource).toContain('export const ProjectIntegrationsSkeletonList =');
    expect(rowFieldsSource).toContain('export const IntegrationRowFields =');
    expect(rowActionsSource).toContain('export const IntegrationRowActions =');
    expect(integrationsUiTypesSource).toContain('export interface IntegrationRowProps');
    expect(integrationsUiTypesSource).toContain('export interface ProjectIntegrationsTabProps');
    expect(integrationsUiTypesSource).toContain('export interface ProjectIntegrationsSkeletonListProps');
  });

  it('delegates ProjectIntegrationsTab and IntegrationRow to extracted modules', () => {
    const tabSource = fs.readFileSync(integrationsTabPath, 'utf8');
    const rowSource = fs.readFileSync(integrationsRowPath, 'utf8');
    const rowFieldsSource = fs.readFileSync(rowFieldsPath, 'utf8');

    expect(tabSource).toContain("from '../model/modules/project-integrations-provider-state';");
    expect(tabSource).toContain("from '../ui/ProjectIntegrationsSkeletonList';");
    expect(tabSource).toContain("from '../model/ui-types';");
    expect(tabSource).toContain('createIntegrationProviderById(INTEGRATION_PROVIDERS)');
    expect(tabSource).toContain('resolveIntegrationProviderState({');
    expect(tabSource).toContain('buildIntegrationExistsById(integrationIds, getProviderState)');
    expect(tabSource).toContain('<ProjectIntegrationsSkeletonList integrations={integrations} />');
    expect(tabSource).not.toContain('interface ProjectIntegrationsTabProps');
    expect(tabSource).not.toContain('INTEGRATION_PROVIDERS.reduce<Record<string, IntegrationProvider>>');
    expect(tabSource).not.toContain('integrationIds.reduce<Record<string, boolean>>');

    expect(rowSource).toContain("from '@/features/integrations/model/modules/integration-row-state';");
    expect(rowSource).toContain("from '@/features/integrations/model/ui-types';");
    expect(rowSource).toContain("import { IntegrationRowFields } from './IntegrationRowFields';");
    expect(rowSource).toContain("import { IntegrationRowActions } from './IntegrationRowActions';");
    expect(rowSource).toContain('hasIntegrationInitialData({ defaultValues, providerExists: providerState?.exists })');
    expect(rowSource).toContain('resolveIntegrationPrimaryLabel({');
    expect(rowSource).toContain('isIntegrationPrimaryActionDisabled({');
    expect(rowSource).toContain('isIntegrationDeleteActionDisabled({');
    expect(rowSource).toContain('<IntegrationRowFields');
    expect(rowSource).toContain('<IntegrationRowActions');
    expect(rowSource).not.toContain('interface IntegrationRowProps');
    expect(rowSource).not.toContain('const getInputType = (field: ProjectIntegrationFieldDefinition) =>');

    expect(rowFieldsSource).toContain('type={resolveIntegrationInputType(field)}');
  });
});
