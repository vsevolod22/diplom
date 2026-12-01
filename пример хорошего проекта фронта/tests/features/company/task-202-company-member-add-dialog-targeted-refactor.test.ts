import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const sharedFormFieldsPath = path.resolve(repoRoot, 'src/features/company/ui/CompanyMemberFormFields.tsx');
const surfacePath = path.resolve(
  repoRoot,
  'src/features/company/modules/MemberAddDialog/ui/CompanyMemberAddDialogSurface.tsx',
);
const typeModulePath = path.resolve(
  repoRoot,
  'src/features/company/modules/MemberAddDialog/model/types/company-member-add-dialog.types.ts',
);

describe('TASK-202 company targeted dialog refactor', () => {
  const sharedFormFieldsSource = fs.readFileSync(sharedFormFieldsPath, 'utf8');
  const surfaceSource = fs.readFileSync(surfacePath, 'utf8');
  const typeModuleSource = fs.readFileSync(typeModulePath, 'utf8');
  const looseAnyPattern = new RegExp(['\\b', 'a', 'ny', '\\b'].join(''));
  const castAnyPattern = new RegExp(['as\\s+', 'a', 'ny'].join(''));

  test('keeps surface/shared form-fields TSX files free from loose any/casts and add-dialog coupling', () => {
    expect(sharedFormFieldsSource).not.toMatch(looseAnyPattern);
    expect(sharedFormFieldsSource).not.toMatch(castAnyPattern);
    expect(sharedFormFieldsSource).toContain('interface CompanyMemberFormFieldsProps');
    expect(sharedFormFieldsSource).toContain("import type { CompanyMemberFormValues } from '../model/form/company-member-form.schema';");

    expect(surfaceSource).not.toMatch(looseAnyPattern);
    expect(surfaceSource).not.toMatch(castAnyPattern);
  });

  test('keeps add-dialog type module focused on dialog-level contracts', () => {
    expect(sharedFormFieldsSource).not.toContain("from '../model/types/company-member-add-dialog.types';");
    expect(surfaceSource).toContain("from '../model/types/company-member-add-dialog.types';");
    expect(typeModuleSource).toContain('export interface CompanyMemberAddDialogProps');
    expect(typeModuleSource).toContain('export interface CompanyMemberAddDialogSurfaceModel');
    expect(typeModuleSource).not.toContain('fallbackError');
    expect(typeModuleSource).not.toContain('labels:');
    expect(typeModuleSource).not.toContain('onFullNameChange');
  });
});
