import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const helpCenterRoot = path.resolve(repoRoot, 'src/features/help-center');
const supportSubmitPath = path.resolve(helpCenterRoot, 'model/submit.ts');
const supportFileUploadPath = path.resolve(helpCenterRoot, 'ui/SupportFileUpload/SupportFileUpload.tsx');
const helpCenterPagePath = path.resolve(repoRoot, 'src/pages/dashboard/help-center/HelpCenterPage.tsx');
const pageAuthAdapterPath = path.resolve(
  repoRoot,
  'src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts',
);

const collectHelpCenterSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectHelpCenterSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-099 help-center boundary contracts', () => {
  it('help-center has no deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!help-center\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = collectHelpCenterSourceFiles(helpCenterRoot);

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('submit boundary consumes explicit current-user input without auth coupling', () => {
    const submitSource = fs.readFileSync(supportSubmitPath, 'utf8');

    expect(submitSource).toContain("import type { HelpCenterCurrentUser } from './types/help-center';");
    expect(submitSource).toContain('currentUser: HelpCenterCurrentUser | null;');
    expect(submitSource).toContain('export const prepareSupportRequestMutationRequest');
    expect(submitSource).not.toContain("from '@/features/auth';");
  });

  it('help-center page resolves auth user through the auth public API', () => {
    const pageSource = fs.readFileSync(helpCenterPagePath, 'utf8');

    expect(pageSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(pageSource).toContain('const { user } = useCurrentUser();');
    expect(pageSource).toContain('const currentUser = user');
    expect(pageSource).toContain('spec: user.spec ?? null,');
    expect(pageSource).toContain('workEmail: user.email ?? null,');
    expect(pageSource).toContain('companyId: user.company_id ?? null,');
    expect(pageSource).toContain('<HelpCenterView currentUser={currentUser} />');
    expect(fs.existsSync(pageAuthAdapterPath)).toBe(false);
  });

  it('support file upload stays on shared formatting utils without feature cross-imports', () => {
    const source = fs.readFileSync(supportFileUploadPath, 'utf8');

    expect(source).toContain("import { cn, formatFileSize } from '@/shared/utils';");
    expect(source).toContain('{formatFileSize(file.size)}');
    expect(source).not.toContain("from '@/features/upload-meeting/model/utils';");
  });
});
