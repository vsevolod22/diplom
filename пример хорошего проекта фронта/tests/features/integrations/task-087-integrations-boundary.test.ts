import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const integrationsRoot = path.resolve(repoRoot, 'src/features/integrations');
const integrationsApiPath = path.resolve(integrationsRoot, 'model/api/use-integration-creds.ts');
const integrationsTabPath = path.resolve(integrationsRoot, 'modules/ProjectIntegrationsTab.tsx');
const integrationsAuthBoundaryPath = path.resolve(integrationsRoot, 'model/auth-boundary.ts');
const integrationsProjectBoundaryPath = path.resolve(integrationsRoot, 'model/project-boundary.ts');
const integrationsAuthErrorAdapterPath = path.resolve(
  integrationsRoot,
  'model/adapters/integrations-auth-error.auth-adapter.ts',
);
const integrationsCurrentUserRoleAdapterPath = path.resolve(
  integrationsRoot,
  'model/adapters/integrations-current-user-role.auth-adapter.ts',
);
const integrationsAuthErrorPortPath = path.resolve(
  integrationsRoot,
  'model/ports/integrations-auth-error.port.ts',
);
const integrationsCurrentUserRolePortPath = path.resolve(
  integrationsRoot,
  'model/ports/integrations-current-user-role.port.ts',
);

const collectIntegrationsSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectIntegrationsSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx'))) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-087 integrations boundary contracts', () => {
  it('integrations feature has no deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!integrations\b)[^'"]+\/(model|modules|ui|lib|api)\//;
    const files = collectIntegrationsSourceFiles(integrationsRoot);

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter(
            (line) =>
              forbiddenPattern.test(line),
          )
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('integrations hooks/ui rely on local boundary files for auth/projects', () => {
    const apiSource = fs.readFileSync(integrationsApiPath, 'utf8');
    const tabSource = fs.readFileSync(integrationsTabPath, 'utf8');
    const authBoundarySource = fs.readFileSync(integrationsAuthBoundaryPath, 'utf8');
    const projectBoundarySource = fs.readFileSync(integrationsProjectBoundaryPath, 'utf8');

    expect(apiSource).toContain("import { formatIntegrationAuthErrorMessage } from '../auth-boundary';");
    expect(apiSource).not.toContain("from '@/features/auth'");

    expect(tabSource).toContain("import { useIntegrationsCurrentUserRole } from '../model/auth-boundary';");
    expect(tabSource).toContain("import { IntegrationsProjectInfoHeader } from '../model/project-boundary';");
    expect(tabSource).not.toContain("from '@/features/auth'");
    expect(tabSource).not.toContain("from '@/features/projects'");

    expect(authBoundarySource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(authBoundarySource).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(authBoundarySource).toContain('return formatErrorMessage(detail as IntegrationAuthErrorDetail);');
    expect(authBoundarySource).toContain('const { user } = useCurrentUser();');
    expect(authBoundarySource).toContain('return user?.role ?? null;');
    expect(authBoundarySource).not.toMatch(/from ['"]@\/features\/auth\/(model|modules|ui|lib)\//);

    expect(projectBoundarySource).toContain("import { cn } from '@/shared/utils';");
    expect(projectBoundarySource).toContain("import { useTranslation } from 'react-i18next';");
    expect(projectBoundarySource).toContain('export interface IntegrationsProjectInfoHeaderProps {');
    expect(projectBoundarySource).toContain(
      'export const IntegrationsProjectInfoHeader: ComponentType<IntegrationsProjectInfoHeaderProps> = ({',
    );
    expect(projectBoundarySource).toContain("const resolvedTitle = title ?? t('form.info_title');");
    expect(projectBoundarySource).not.toContain("from '@/features/projects'");
    expect(fs.existsSync(integrationsAuthErrorAdapterPath)).toBe(false);
    expect(fs.existsSync(integrationsCurrentUserRoleAdapterPath)).toBe(false);
    expect(fs.existsSync(integrationsAuthErrorPortPath)).toBe(false);
    expect(fs.existsSync(integrationsCurrentUserRolePortPath)).toBe(false);
  });
});
