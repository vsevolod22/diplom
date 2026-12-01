import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-194 integrations UI stack decomposition', () => {
  it('keeps integrations UI components decomposed under Wave E soft-limit', () => {
    const integrationRow = readSource('src/features/integrations/ui/IntegrationRow.tsx');
    const integrationRowFields = readSource('src/features/integrations/ui/IntegrationRowFields.tsx');
    const integrationRowActions = readSource('src/features/integrations/ui/IntegrationRowActions.tsx');
    const integrationRowLoc = integrationRow.split('\n').length;

    expect(integrationRowLoc).toBeLessThanOrEqual(200);
    expect(integrationRow).toContain("import { IntegrationRowFields } from './IntegrationRowFields';");
    expect(integrationRow).toContain("import { IntegrationRowActions } from './IntegrationRowActions';");
    expect(integrationRow).toContain('<IntegrationRowFields');
    expect(integrationRow).toContain('<IntegrationRowActions');

    expect(integrationRowFields).toContain('className="grid gap-3 md:grid-cols-2"');
    expect(integrationRowFields).toContain('type={resolveIntegrationInputType(field)}');
    expect(integrationRowActions).toContain('className="flex justify-end gap-3 pt-2"');
    expect(integrationRowActions).toContain('{disconnectLabel}');
  });

  it('moves integrations UI props/types contracts from TSX into model/ui-types module', () => {
    const uiTypes = readSource('src/features/integrations/model/ui-types.ts');
    const integrationsTab = readSource('src/features/integrations/modules/ProjectIntegrationsTab.tsx');
    const integrationRow = readSource('src/features/integrations/ui/IntegrationRow.tsx');
    const skeletonList = readSource('src/features/integrations/ui/ProjectIntegrationsSkeletonList.tsx');
    const integrationLogo = readSource('src/features/integrations/ui/IntegrationLogo.tsx');

    expect(uiTypes).toContain('export interface ProjectIntegrationsTabProps');
    expect(uiTypes).toContain('export interface ProjectIntegrationsSkeletonListProps');
    expect(uiTypes).toContain('export interface IntegrationRowProps');
    expect(uiTypes).toContain('export interface IntegrationRowFieldsProps');
    expect(uiTypes).toContain('export interface IntegrationRowActionsProps');
    expect(uiTypes).toContain('export interface IntegrationLogoProps');
    expect(uiTypes).toContain('export type IntegrationIconComponent');
    expect(uiTypes).toContain('export type IntegrationIconMap');
    expect(uiTypes).toContain('export type IntegrationProviderStateByProvider');

    expect(integrationsTab).toContain("from '../model/ui-types';");
    expect(integrationsTab).toContain('ProjectIntegrationsTabProps');
    expect(integrationsTab).not.toContain('interface ProjectIntegrationsTabProps');

    expect(integrationRow).toContain("from '@/features/integrations/model/ui-types';");
    expect(integrationRow).toContain('const integrationIcons: IntegrationIconMap = {');
    expect(integrationRow).not.toContain('interface IntegrationRowProps');
    expect(integrationRow).not.toContain('Record<string, ComponentType<SVGProps<SVGSVGElement>>>');

    expect(skeletonList).toContain("from '@/features/integrations/model/ui-types';");
    expect(skeletonList).not.toContain('interface ProjectIntegrationsSkeletonListProps');

    expect(integrationLogo).toContain("from '@/features/integrations/model/ui-types';");
    expect(integrationLogo).not.toContain('interface IntegrationLogoProps');
  });
});
