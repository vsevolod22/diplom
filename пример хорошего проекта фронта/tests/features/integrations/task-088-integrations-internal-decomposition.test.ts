import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const integrationsTabPath = path.resolve(
  repoRoot,
  'src/features/integrations/modules/ProjectIntegrationsTab.tsx',
);
const tabStateModulePath = path.resolve(
  repoRoot,
  'src/features/integrations/model/modules/project-integrations-tab-state.ts',
);

describe('TASK-088 integrations internal decomposition contracts', () => {
  it('ProjectIntegrationsTab delegates state helpers to model/modules', () => {
    const source = fs.readFileSync(integrationsTabPath, 'utf8');

    expect(source).toContain("from '../model/modules/project-integrations-tab-state';");
    expect(source).toContain('resolveExpandedIntegrationIds');
    expect(source).toContain('keepIncompleteIntegrationsExpanded');
    expect(source).toContain('isProjectIntegrationComplete');

    expect(source).not.toContain('const currentExists: Record<string, boolean> = {};');
    expect(source).not.toContain('const hasRequiredValues = integration.fields');
    expect(source).not.toContain('const closingIds = prev.filter');
  });

  it('project integrations tab state module exports centralized helpers', () => {
    const source = fs.readFileSync(tabStateModulePath, 'utf8');

    expect(source).toContain('export const hasRequiredIntegrationInitialValues');
    expect(source).toContain('export const isProjectIntegrationComplete');
    expect(source).toContain('export const resolveExpandedIntegrationIds');
    expect(source).toContain('export const keepIncompleteIntegrationsExpanded');
  });
});
