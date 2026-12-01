import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const helpCenterFeatureRoot = path.resolve(repoRoot, 'src/features/help-center');
const helpCenterPagePath = path.resolve(repoRoot, 'src/pages/dashboard/help-center/HelpCenterPage.tsx');
const helpCenterPageAdapterPath = path.resolve(
  repoRoot,
  'src/pages/dashboard/help-center/model/adapters/help-center-current-user.auth-adapter.ts',
);
const helpCenterViewPath = path.resolve(helpCenterFeatureRoot, 'modules/HelpCenterView/HelpCenterView.tsx');
const supportModalPath = path.resolve(helpCenterFeatureRoot, 'modules/SupportModal/SupportModal.tsx');
const supportSubmitPath = path.resolve(helpCenterFeatureRoot, 'model/submit.ts');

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

describe('TASK-165 help-center stack boundary contracts', () => {
  it('help-center feature has no direct auth imports', () => {
    const files = collectSourceFiles(helpCenterFeatureRoot);
    const forbiddenPattern = /from ['"]@\/features\/auth(?:['"]|\/)/;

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

  it('dashboard help page resolves auth boundary through the auth public API', () => {
    const pageSource = fs.readFileSync(helpCenterPagePath, 'utf8');

    expect(pageSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(pageSource).toContain('const { user } = useCurrentUser();');
    expect(pageSource).toContain('const currentUser = user');
    expect(pageSource).toContain('spec: user.spec ?? null,');
    expect(pageSource).toContain('workEmail: user.email ?? null,');
    expect(pageSource).toContain('companyId: user.company_id ?? null,');
    expect(pageSource).toContain('<HelpCenterView currentUser={currentUser} />');
    expect(fs.existsSync(helpCenterPageAdapterPath)).toBe(false);
  });

  it('current user contract is passed through view/modal/submit boundary without auth coupling', () => {
    const viewSource = fs.readFileSync(helpCenterViewPath, 'utf8');
    const modalSource = fs.readFileSync(supportModalPath, 'utf8');
    const submitSource = fs.readFileSync(supportSubmitPath, 'utf8');

    expect(viewSource).toContain('interface HelpCenterViewProps {');
    expect(viewSource).toContain('<SupportModal currentUser={currentUser} />');

    expect(modalSource).toContain('interface SupportModalProps {');
    expect(modalSource).toContain('currentUser,');
    expect(modalSource).toContain('prepareSupportRequestMutationRequest({ values, currentUser, defaultPosition })');
    expect(modalSource).not.toContain('useSupportRequest({');

    expect(submitSource).toContain("import type { HelpCenterCurrentUser } from './types/help-center';");
    expect(submitSource).toContain('currentUser: HelpCenterCurrentUser | null;');
    expect(submitSource).toContain('resolveSupportRequestPosition(currentUser, defaultPosition)');
    expect(submitSource).not.toContain("from '@/features/auth';");
  });
});
