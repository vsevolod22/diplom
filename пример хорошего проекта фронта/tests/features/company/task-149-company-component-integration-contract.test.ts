import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-149 company component integration contracts', () => {
  it('keeps /company route integrated with company component stack and confirm dialog wiring', () => {
    const companyPage = readSource('src/pages/dashboard/company/CompanyPage.tsx');

    expect(companyPage.source).toContain(
      "import { CompanyMemberAddDialog, CompanyMemberEditDialog, CompanyOverviewShell } from '@/features/company';",
    );
    expect(companyPage.source).toContain("import { useCompanyPageModel } from './model/hooks/use-company-page-model';");
    expect(companyPage.source).toContain('<CompanyOverviewShell {...shellProps} />');
    expect(companyPage.source).toContain('{memberDialogProps && <CompanyMemberEditDialog {...memberDialogProps} />}');
    expect(companyPage.source).toContain('{addMemberDialogProps && <CompanyMemberAddDialog {...addMemberDialogProps} />}');
    expect(companyPage.source).toContain('open={deleteMemberConfirm.isOpen}');
    expect(companyPage.source).toContain('if (!open && !deleteMemberConfirm.isProcessing) {');
    expect(companyPage.source).toContain('deleteMemberConfirm.onCancel();');
    expect(companyPage.source).toContain('onClick={() => {');
    expect(companyPage.source).toContain('void deleteMemberConfirm.onConfirm();');
    expect(companyPage.source).toContain('onClick={deleteMemberConfirm.onCancel}');
  });

  it('keeps company page model orchestration delegated to public feature hooks and S2 helper modules', () => {
    const companyPageModel = readSource('src/pages/dashboard/company/model/hooks/use-company-page-model.ts');
    const companyPageMemberManagement = readSource(
      'src/pages/dashboard/company/model/hooks/use-company-page-member-management.ts',
    );
    const companyIndex = readSource('src/features/company/index.ts');
    const companyPageMembersModule = readSource(
      'src/features/company/model/modules/company-page/company-page-members.ts',
    );
    const companyPageShellModule = readSource('src/features/company/model/modules/company-page/company-page-shell.ts');

    expect(companyPageModel.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(companyPageModel.source).toContain("from '@/features/company';");
    expect(companyPageModel.source).toContain('resolveCompanyMembersAccess({');
    expect(companyPageModel.source).toContain('buildCompanyPageShellProps({');
    expect(companyPageModel.source).toContain("import { useCompanyPageMemberManagement } from './use-company-page-member-management';");
    expect(companyPageModel.source).toContain("enabled: Boolean(companyId),");
    expect(companyPageModel.source).toContain("shellProps.state === 'ready'");
    expect(companyPageModel.source).not.toContain('useCompanyUserContext');
    expect(companyPageModel.source).not.toMatch(/feature-internals/);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);

    expect(companyIndex.source).toContain("export { buildCompanyPageShellProps } from './model/modules/company-page/company-page-shell';");
    expect(companyIndex.source).toContain("export { findCompanyMemberById } from './model/modules/company-page/company-page-members';");
    expect(companyIndex.source).toContain("export { resolveCompanyMembersAccess } from './model/modules/company-page/company-page-members';");
    expect(companyIndex.source).toContain("export { isSelfCompanyMemberInvite } from './model/modules/company-page/company-page-members';");

    expect(companyPageMembersModule.source).toContain('export const findCompanyMemberById =');
    expect(companyPageMembersModule.source).toContain('export const resolveCompanyMembersAccess =');
    expect(companyPageShellModule.source).toContain('export const buildCompanyPageShellProps =');
    expect(companyPageMemberManagement.source).toContain('findCompanyMemberById(members, editingMemberId)');
    expect(companyPageMemberManagement.source).toContain('await addMember({ companyId, email, roleLabel: role, spec });');
    expect(companyPageMemberManagement.source).toContain('const deleteMemberConfirm = useMemo<CompanyPageModelResult[\'deleteMemberConfirm\']>(');
    expect(companyPageMemberManagement.source).toContain("toast.warning(t('member_delete.self_forbidden'));");
  });

  it('keeps add/edit dialog contracts while using typed public auth lookup', () => {
    const addDialog = readSource('src/features/company/modules/MemberAddDialog/CompanyMemberAddDialog.tsx');
    const addDialogHook = readSource(
      'src/features/company/modules/MemberAddDialog/model/hooks/use-company-member-add-dialog.ts',
    );
    const editDialog = readSource('src/features/company/modules/MemberEditDialog/CompanyMemberEditDialog.tsx');
    const editDialogHook = readSource(
      'src/features/company/modules/MemberEditDialog/model/hooks/use-company-member-edit-dialog.ts',
    );

    expect(addDialog.source).toContain("import { useCompanyMemberAddDialog } from './model/hooks/use-company-member-add-dialog';");
    expect(addDialog.source).toContain("import { FormProvider } from 'react-hook-form';");
    expect(addDialog.source).toContain("import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';");
    expect(addDialogHook.source).toContain("import { useCurrentUser, useListUsers } from '@/features/auth';");
    expect(addDialogHook.source).toContain('const refetchResult = await fetchUsers();');
    expect(addDialogHook.source).toContain('const lookupUsers = refetchResult.data?.data ?? [];');
    expect(addDialogHook.source).toContain('const lookupCount = refetchResult.data?.count ?? lookupUsers.length;');
    expect(addDialogHook.source).toContain(
      "form.setError('corporateEmail', { type: 'validate', message: 'errors.user_not_found' });",
    );
    expect(addDialogHook.source).toContain(
      "form.setError('corporateEmail', { type: 'validate', message: 'errors.multiple_users' });",
    );
    expect(addDialogHook.source).toContain('await onSubmit({');
    expect(addDialogHook.source).toContain('email: values.corporateEmail,');
    expect(addDialogHook.source).toContain('role: values.role,');
    expect(addDialogHook.source).toContain('spec: values.position,');
    expect(addDialog.source).toContain("import { CompanyMemberAddDialogSurface } from './ui/CompanyMemberAddDialogSurface';");
    expect(addDialog.source).toContain('<CompanyMemberAddDialogSurface');
    expect(addDialog.source).toContain('formFields={formFields}');
    expect(addDialogHook.source).not.toContain('validateCompanyMemberFormBeforeLookup');
    expect(addDialogHook.source).not.toContain('resolveCompanyMemberLookupError');
    expect(addDialogHook.source).not.toContain('isCompanyMemberFormValid');

    expect(editDialog.source).toContain("import { FormProvider } from 'react-hook-form';");
    expect(editDialog.source).toContain("import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';");
    expect(editDialog.source).toContain("import { useCompanyMemberEditDialog } from './model/hooks/use-company-member-edit-dialog';");
    expect(editDialogHook.source).toContain('const form = useCompanyMemberForm({');
    expect(editDialogHook.source).toContain('const { reset } = form;');
    expect(editDialogHook.source).toContain('reset(defaultValues ?? companyMemberFormDefaultValues);');
    expect(editDialog.source).toContain('<FormProvider {...form}>');
    expect(editDialog.source).toContain('<CompanyMemberFormFields');
    expect(editDialog.source).toContain('roleOptions={resolvedRoleOptions}');
    expect(editDialog.source).toContain('readOnlyIdentity');
    expect(editDialog.source).toContain('return isMobile ? renderDrawer() : renderDialog();');
    expect(editDialog.source).not.toContain('latestDefaultsRef');
    expect(editDialog.source).not.toContain('formDefaults');
  });
});
