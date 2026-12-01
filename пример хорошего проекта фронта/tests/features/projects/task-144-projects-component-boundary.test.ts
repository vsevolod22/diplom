import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const projectsRoot = path.resolve(repoRoot, 'src/features/projects');
const projectsPagesRoot = path.resolve(repoRoot, 'src/pages/dashboard/projects');

const createProjectDialogPath = path.resolve(projectsRoot, 'modules/create-project/CreateProjectDialog.tsx');
const projectAccessTabPath = path.resolve(projectsRoot, 'modules/settings/ProjectAccessTab.tsx');
const projectSettingsDialogPath = path.resolve(projectsRoot, 'modules/settings/ProjectSettingsDialog.tsx');

const projectsUserContextAdapterPath = path.resolve(
  projectsRoot,
  'model/adapters/projects-user-context.auth-adapter.ts',
);
const projectsCompanyUsersAdapterPath = path.resolve(
  projectsRoot,
  'model/adapters/projects-company-users.company-adapter.ts',
);
const projectsCompanyUsersPortPath = path.resolve(projectsRoot, 'model/ports/projects-company-users.port.ts');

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

describe('TASK-144 projects component boundary contracts', () => {
  it('keeps auth/company imports on the expected owner modules after wave-2 cleanup', () => {
    const allowedAuthFiles = new Set([createProjectDialogPath, projectAccessTabPath, projectSettingsDialogPath]);
    const allowedCompanyFiles = new Set([createProjectDialogPath, projectAccessTabPath]);
    const sourceFiles = [...collectSourceFiles(projectsRoot), ...collectSourceFiles(projectsPagesRoot)];

    const authViolations = sourceFiles
      .filter((filePath) => !allowedAuthFiles.has(filePath))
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
              normalized.includes("from '@/features/auth/") ||
              normalized.includes('from "@/features/auth/')
            );
          })
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    const companyViolations = sourceFiles
      .filter((filePath) => !allowedCompanyFiles.has(filePath))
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
              normalized.includes("from '@/features/company'") ||
              normalized.includes('from "@/features/company"')
            );
          })
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(authViolations).toEqual([]);
    expect(companyViolations).toEqual([]);
    expect(fs.existsSync(projectsUserContextAdapterPath)).toBe(false);
    expect(fs.existsSync(projectsCompanyUsersAdapterPath)).toBe(false);
    expect(fs.existsSync(projectsCompanyUsersPortPath)).toBe(false);
  });

  it('projects dialogs/tabs consume auth and company data directly from owner features', () => {
    const createDialogSource = fs.readFileSync(createProjectDialogPath, 'utf8');
    const accessTabSource = fs.readFileSync(projectAccessTabPath, 'utf8');
    const settingsDialogSource = fs.readFileSync(projectSettingsDialogPath, 'utf8');

    expect(createDialogSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(createDialogSource).toContain("import { useListCompanyUsers } from '@/features/company';");
    expect(createDialogSource).toContain('const { user: authUser } = useCurrentUser();');
    expect(createDialogSource).toContain('const currentCompanyId = authUser?.company_id ?? null;');
    expect(createDialogSource).toContain("const { users, isLoading: isLoadingUsers } = useListCompanyUsers(currentCompanyId, 'active');");

    expect(accessTabSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(accessTabSource).toContain("import { useListCompanyUsers } from '@/features/company';");
    expect(accessTabSource).toContain('const { user } = useCurrentUser();');
    expect(accessTabSource).toContain('const companyId = user?.company_id ?? null;');
    expect(accessTabSource).toContain("const { users: companyUsers } = useListCompanyUsers(companyId, 'active');");

    expect(settingsDialogSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(settingsDialogSource).toContain('const { user } = useCurrentUser();');
    expect(settingsDialogSource).toContain('const userId = user?.id ?? null;');
  });
});
