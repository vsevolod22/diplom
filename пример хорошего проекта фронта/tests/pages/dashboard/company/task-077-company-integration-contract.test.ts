import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-077 company integration contracts on key pages', () => {
  it('company page composes shell and dialogs through page model contract', () => {
    const companyPage = readSource('src/pages/dashboard/company/CompanyPage.tsx');

    expect(companyPage.source).toContain(
      "import { CompanyMemberAddDialog, CompanyMemberEditDialog, CompanyOverviewShell } from '@/features/company';",
    );
    expect(companyPage.source).toContain("import { useCompanyPageModel } from './model/hooks/use-company-page-model';");
    expect(companyPage.source).toContain('<CompanyOverviewShell {...shellProps} />');
    expect(companyPage.source).toContain('{memberDialogProps && <CompanyMemberEditDialog {...memberDialogProps} />}');
    expect(companyPage.source).toContain('{addMemberDialogProps && <CompanyMemberAddDialog {...addMemberDialogProps} />}');
    expect(companyPage.source).toContain('open={deleteMemberConfirm.isOpen}');
    expect(companyPage.source).toContain('onClick={deleteMemberConfirm.onConfirm}');
    expect(companyPage.source).toContain('onClick={deleteMemberConfirm.onCancel}');
  });

  it('company page model keeps query gating and member actions orchestration contracts', () => {
    const model = readSource('src/pages/dashboard/company/model/hooks/use-company-page-model.ts');

    expect(model.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(model.source).toContain('useCompanyMemberService,');
    expect(model.source).toContain('useCompanyMembers({');
    expect(model.source).toContain('companyId: companyId ?? undefined,');
    expect(model.source).toContain('enabled: Boolean(companyId),');

    expect(model.source).toContain('const { addMember, updateMember, deleteMember, isAddingMember, isUpdatingMember, isDeletingMember } =');
    expect(model.source).toContain('if (user?.id && memberId === user.id) {');
    expect(model.source).toContain("toast.warning(t('member_delete.self_forbidden'));");
    expect(model.source).toContain("toast.warning(t('member_add.self_forbidden', { defaultValue: 'Нельзя добавить себя' }));");

    expect(model.source).toContain('await addMember({ companyId, email, roleLabel: role, spec });');
    expect(model.source).toContain('await updateMember({ companyId, memberId: editingMemberId, values });');
    expect(model.source).toContain('await deleteMember({ companyId, memberId: pendingDeleteMemberId });');
    expect(model.source).toContain('shellProps.state === \'ready\'');
    expect(model.source).toContain('onRetry: refetch,');
  });

  it('add member dialog preserves lookup-submit contract on top of shared RHF form stack', () => {
    const addDialog = readSource('src/features/company/modules/MemberAddDialog/CompanyMemberAddDialog.tsx');

    expect(addDialog.source).toContain("import { useListUsers } from '@/features/auth';");
    expect(addDialog.source).toContain('const form = useCompanyMemberForm({');
    expect(addDialog.source).toContain("mode: 'onChange',");
    expect(addDialog.source).toContain("import { FormProvider } from 'react-hook-form';");
    expect(addDialog.source).toContain("import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';");
    expect(addDialog.source).toContain('const refetchResult = await fetchUsers();');
    expect(addDialog.source).toContain('const lookupUsers = refetchResult.data?.data ?? [];');
    expect(addDialog.source).toContain('const lookupCount = refetchResult.data?.count ?? lookupUsers.length;');
    expect(addDialog.source).toContain("form.setError('corporateEmail', { type: 'validate', message: 'errors.user_not_found' });");
    expect(addDialog.source).toContain("form.setError('corporateEmail', { type: 'validate', message: 'errors.multiple_users' });");
    expect(addDialog.source).toContain('await onSubmit({');
    expect(addDialog.source).toContain('email: values.corporateEmail,');
    expect(addDialog.source).toContain('role: values.role,');
    expect(addDialog.source).toContain('spec: values.position,');
    expect(addDialog.source).toContain("import { CompanyMemberAddDialogSurface } from './ui/CompanyMemberAddDialogSurface';");
    expect(addDialog.source).toContain('<CompanyMemberAddDialogSurface');
    expect(addDialog.source).toContain('onSubmit={submit}');
  });
});
