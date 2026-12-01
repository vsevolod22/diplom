import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const companyRoot = path.resolve(repoRoot, 'src/features/company');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const resolveTsxFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...resolveTsxFiles(absolutePath));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.tsx')) {
      files.push(path.relative(repoRoot, absolutePath).split(path.sep).join('/'));
    }
  }

  return files;
};

describe('TASK-190 company ui stack decomposition contracts', () => {
  it('keeps company UI audit hotspots below 200 LOC after decomposition', () => {
    const overSoftLimit = resolveTsxFiles(companyRoot)
      .map((relativePath) => ({
        relativePath,
        loc: fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8').split('\n').length,
      }))
      .filter((entry) => entry.loc > 200);

    expect(overSoftLimit).toEqual([]);
  });

  it('extracts MemberAddDialog types and UI shells into dedicated modules', () => {
    const addDialog = readSource('src/features/company/modules/MemberAddDialog/CompanyMemberAddDialog.tsx');
    const dialogTypes = readSource(
      'src/features/company/modules/MemberAddDialog/model/types/company-member-add-dialog.types.ts',
    );
    const dialogSurface = readSource(
      'src/features/company/modules/MemberAddDialog/ui/CompanyMemberAddDialogSurface.tsx',
    );
    const sharedFormFields = readSource('src/features/company/ui/CompanyMemberFormFields.tsx');

    expect(addDialog.source).toContain("from './model/types/company-member-add-dialog.types';");
    expect(addDialog.source).toContain("from '../../ui/CompanyMemberFormFields';");
    expect(addDialog.source).toContain("from './ui/CompanyMemberAddDialogSurface';");
    expect(addDialog.source).toContain('<CompanyMemberAddDialogSurface');
    expect(addDialog.source).toContain('<CompanyMemberFormFields roleOptions={companyMemberRoleOptions} isSubmitting={isBusy} />');
    expect(addDialog.source).toContain('onSubmit={submit}');
    expect(addDialog.source).not.toContain('interface CompanyMemberAddDialogProps');

    expect(dialogTypes.source).toContain('export interface CompanyMemberAddDialogProps');
    expect(dialogTypes.source).toContain('export interface CompanyMemberAddDialogSurfaceModel');
    expect(dialogSurface.source).toContain('export const CompanyMemberAddDialogSurface =');
    expect(sharedFormFields.source).toContain('export const CompanyMemberFormFields =');
  });
});
