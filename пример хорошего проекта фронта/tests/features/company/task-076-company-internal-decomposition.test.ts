import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const addDialogPath = path.resolve(repoRoot, 'src/features/company/modules/MemberAddDialog/CompanyMemberAddDialog.tsx');

describe('TASK-076 company internal decomposition contracts', () => {
  it('CompanyMemberAddDialog delegates form rendering to shared RHF field block', () => {
    const source = fs.readFileSync(addDialogPath, 'utf8');

    expect(source).toContain('const form = useCompanyMemberForm({');
    expect(source).toContain("import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';");
    expect(source).toContain('<FormProvider {...form}>');
    expect(source).toContain('<CompanyMemberFormFields roleOptions={companyMemberRoleOptions} isSubmitting={isBusy} />');
    expect(source).not.toContain('setFullName');
    expect(source).not.toContain('setEmail');
    expect(source).not.toContain('setSpec');
    expect(source).not.toContain('setRole');
  });

  it('keeps add dialog free from bespoke validation helpers after RHF migration', () => {
    const source = fs.readFileSync(addDialogPath, 'utf8');

    expect(source).not.toContain('validateCompanyMemberFormBeforeLookup');
    expect(source).not.toContain('resolveCompanyMemberLookupError');
    expect(source).not.toContain('isCompanyMemberFormValid');
  });
});
