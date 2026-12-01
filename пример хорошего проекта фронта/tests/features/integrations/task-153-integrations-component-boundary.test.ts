import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const integrationsRoot = path.resolve(repoRoot, 'src/features/integrations');
const integrationsTabPath = path.resolve(integrationsRoot, 'modules/ProjectIntegrationsTab.tsx');
const integrationsApiPath = path.resolve(integrationsRoot, 'model/api/use-integration-creds.ts');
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

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-153 integrations component boundary contracts', () => {
  it('keeps direct auth imports constrained to auth-boundary and project imports out of the feature', () => {
    const allowedCrossFeatureFiles = new Set([integrationsAuthBoundaryPath]);

    const files = collectSourceFiles(integrationsRoot).filter(
      (filePath) => !allowedCrossFeatureFiles.has(filePath),
    );

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => {
            const normalized = line.trim();
            return (
              normalized.includes("from '@/features/auth'") ||
              normalized.includes('from "@/features/auth"') ||
              normalized.includes("from '@/features/projects'") ||
              normalized.includes('from "@/features/projects"')
            );
          })
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(files).toContain(integrationsTabPath);
    expect(files).toContain(integrationsApiPath);
  });

  it('keeps integrations tab/api wired through stable boundary facades', () => {
    const tabSource = fs.readFileSync(integrationsTabPath, 'utf8');
    const apiSource = fs.readFileSync(integrationsApiPath, 'utf8');
    const authBoundarySource = fs.readFileSync(integrationsAuthBoundaryPath, 'utf8');
    const projectBoundarySource = fs.readFileSync(integrationsProjectBoundaryPath, 'utf8');

    expect(tabSource).toContain("import { useIntegrationsCurrentUserRole } from '../model/auth-boundary';");
    expect(tabSource).toContain("import { IntegrationsProjectInfoHeader } from '../model/project-boundary';");
    expect(tabSource).not.toContain("from '@/features/auth'");
    expect(tabSource).not.toContain("from '@/features/projects'");

    expect(apiSource).toContain("import { formatIntegrationAuthErrorMessage } from '../auth-boundary';");
    expect(apiSource).not.toContain("from '@/features/auth'");

    expect(authBoundarySource).toContain(
      "import { useCurrentUser } from '@/features/auth';",
    );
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
    expect(projectBoundarySource).toContain("const resolvedTitle = title ?? t('form.info_title');");
    expect(projectBoundarySource).not.toContain("from '@/features/projects'");
    expect(fs.existsSync(integrationsAuthErrorAdapterPath)).toBe(false);
    expect(fs.existsSync(integrationsCurrentUserRoleAdapterPath)).toBe(false);
  });
});
