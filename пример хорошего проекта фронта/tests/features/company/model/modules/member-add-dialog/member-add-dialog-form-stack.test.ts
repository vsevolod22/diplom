import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../../../');
const addDialogPath = path.resolve(repoRoot, 'src/features/company/modules/MemberAddDialog/CompanyMemberAddDialog.tsx');
const sharedFieldsPath = path.resolve(repoRoot, 'src/features/company/ui/CompanyMemberFormFields.tsx');

describe('member add dialog form stack', () => {
  it('uses the shared RHF field block and submit contract', () => {
    const addDialogSource = fs.readFileSync(addDialogPath, 'utf8');

    expect(addDialogSource).toContain('const form = useCompanyMemberForm({');
    expect(addDialogSource).toContain("mode: 'onChange',");
    expect(addDialogSource).toContain("import { FormProvider } from 'react-hook-form';");
    expect(addDialogSource).toContain("import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';");
    expect(addDialogSource).toContain('<FormProvider {...form}>');
    expect(addDialogSource).toContain('<CompanyMemberFormFields roleOptions={companyMemberRoleOptions} isSubmitting={isBusy} />');
    expect(addDialogSource).toContain("import { CompanyMemberAddDialogSurface } from './ui/CompanyMemberAddDialogSurface';");
    expect(addDialogSource).toContain('onSubmit={submit}');
  });

  it('keeps shared company member fields as the only field renderer', () => {
    const sharedFieldsSource = fs.readFileSync(sharedFieldsPath, 'utf8');

    expect(fs.existsSync(sharedFieldsPath)).toBe(true);
    expect(sharedFieldsSource).toContain('export const CompanyMemberFormFields =');
    expect(sharedFieldsSource).toContain("useFormContext<CompanyMemberFormValues>()");
    expect(sharedFieldsSource).toContain("register('fullName')");
    expect(sharedFieldsSource).toContain("register('corporateEmail')");
    expect(sharedFieldsSource).toContain("register('position')");
    expect(sharedFieldsSource).toContain('name="role"');
  });
});
