import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const companyRoot = path.resolve(repoRoot, 'src/features/company');
const companyPagesRoot = path.resolve(repoRoot, 'src/pages/dashboard/company');
const dashboardFeatureInternalsAdapterPath = path.resolve(
  repoRoot,
  'src/pages/dashboard/model/adapters/feature-internals.ts',
);

const addDialogPath = path.resolve(companyRoot, 'modules/MemberAddDialog/CompanyMemberAddDialog.tsx');
const companyPageModelPath = path.resolve(companyPagesRoot, 'model/hooks/use-company-page-model.ts');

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

describe('TASK-147 company component boundary contracts', () => {
  it('keeps cross-feature imports on public feature APIs only', () => {
    const sourceFiles = [...collectSourceFiles(companyRoot), ...collectSourceFiles(companyPagesRoot)];

    const forbiddenPattern = /from ['"]@\/features\/(?!company\b)[^'"]+\/(model|modules|ui|lib|hooks)\//;

    const violations = sourceFiles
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

  it('member add dialog and company page model use direct public feature hooks', () => {
    const addDialogSource = fs.readFileSync(addDialogPath, 'utf8');
    const addDialogHookSource = fs.readFileSync(
      path.resolve(companyRoot, 'modules/MemberAddDialog/model/hooks/use-company-member-add-dialog.ts'),
      'utf8',
    );
    const companyPageModelSource = fs.readFileSync(companyPageModelPath, 'utf8');

    expect(addDialogHookSource).toContain("import { useCurrentUser, useListUsers } from '@/features/auth';");
    expect(addDialogHookSource).toContain(
      "} = useListUsers({ q: trimmedEmail || undefined, skip: 0, limit: 2 }, { enabled: false });",
    );
    expect(addDialogHookSource).toContain('const form = useCompanyMemberForm({');
    expect(addDialogSource).toContain("import { useCompanyMemberAddDialog } from './model/hooks/use-company-member-add-dialog';");
    expect(addDialogSource).toContain("import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';");
    expect(addDialogHookSource).toContain(
      "form.setError('corporateEmail', { type: 'validate', message: 'errors.user_not_found' });",
    );
    expect(addDialogHookSource).not.toContain('useCompanyUsersLookup');
    expect(addDialogHookSource).not.toContain('resolveCompanyMemberLookupError');

    expect(companyPageModelSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(companyPageModelSource).toContain(
      'const { user, isLoading: isUserLoading } = useCurrentUser();',
    );
    expect(companyPageModelSource).toContain("from '@/features/company';");
    expect(companyPageModelSource).not.toContain('useCompanyUserContext');
    expect(companyPageModelSource).not.toMatch(/feature-internals/);
    expect(fs.existsSync(dashboardFeatureInternalsAdapterPath)).toBe(false);
  });
});
