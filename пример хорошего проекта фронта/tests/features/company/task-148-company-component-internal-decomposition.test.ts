import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const companyPageModelPath = path.resolve(repoRoot, 'src/pages/dashboard/company/model/hooks/use-company-page-model.ts');
const companyPageMembersModulePath = path.resolve(
  repoRoot,
  'src/features/company/model/modules/company-page/company-page-members.ts',
);
const companyUiTypesPath = path.resolve(repoRoot, 'src/features/company/model/ui-types.ts');
const companyPageShellModulePath = path.resolve(
  repoRoot,
  'src/features/company/model/modules/company-page/company-page-shell.ts',
);

describe('TASK-148 company component internal decomposition contracts', () => {
  it('extracts reusable company page helpers into model/modules', () => {
    expect(fs.existsSync(companyPageMembersModulePath)).toBe(true);
    expect(fs.existsSync(companyPageShellModulePath)).toBe(true);

    const membersModuleSource = fs.readFileSync(companyPageMembersModulePath, 'utf8');
    const shellModuleSource = fs.readFileSync(companyPageShellModulePath, 'utf8');

    expect(membersModuleSource).toContain('export const findCompanyMemberById =');
    expect(membersModuleSource).toContain('export const resolveCompanyMembersAccess =');
    expect(membersModuleSource).toContain('export const isSelfCompanyMemberInvite =');

    expect(shellModuleSource).toContain('export const buildCompanyPageShellProps =');
    expect(shellModuleSource).toContain("tabs: companyTabs,");
  });

  it('delegates page model role/access/member lookup logic to extracted helpers', () => {
    const source = fs.readFileSync(companyPageModelPath, 'utf8');

    expect(source).toContain("buildCompanyPageShellProps,");
    expect(source).toContain("findCompanyMemberById,");
    expect(source).toContain("resolveCompanyMembersAccess,");
    expect(source).toContain('resolveCompanyMembersAccess({');
    expect(source).toContain('findCompanyMemberById(members, editingMemberId)');
    expect(source).toContain('findCompanyMemberById(members, pendingDeleteMemberId)?.name');
    expect(source).toContain('isSelfCompanyMemberInvite({ email, currentUserEmail: user?.email })');
    expect(source).toContain('buildCompanyPageShellProps({');

    expect(source).not.toContain('members.find((member) => member.id === user.id)?.role?.toLowerCase()');
    expect(source).not.toContain('email.trim().toLowerCase() === user.email.trim().toLowerCase()');
    expect(source).not.toContain('companyTabs,');
  });

  it('extracts company overview and edit-dialog UI props contracts into model/ui-types', () => {
    const companyOverviewError = fs.readFileSync(
      path.resolve(repoRoot, 'src/features/company/modules/CompanyOverview/CompanyOverviewError.tsx'),
      'utf8',
    );
    const companyOverviewSection = fs.readFileSync(
      path.resolve(repoRoot, 'src/features/company/modules/CompanyOverview/CompanyOverviewSection.tsx'),
      'utf8',
    );
    const companyMemberEditDialog = fs.readFileSync(
      path.resolve(repoRoot, 'src/features/company/modules/MemberEditDialog/CompanyMemberEditDialog.tsx'),
      'utf8',
    );
    const companyOverviewShell = fs.readFileSync(
      path.resolve(repoRoot, 'src/features/company/ui/CompanyOverviewShell.tsx'),
      'utf8',
    );
    const companyUiTypes = fs.readFileSync(companyUiTypesPath, 'utf8');

    expect(companyUiTypes).toContain('export interface CompanyOverviewErrorProps');
    expect(companyUiTypes).toContain('export interface CompanyOverviewSectionProps');
    expect(companyUiTypes).toContain('export interface CompanyMemberEditDialogProps');
    expect(companyUiTypes).toContain('export type CompanyOverviewShellProps =');

    expect(companyOverviewError).toContain("from '../../model/ui-types';");
    expect(companyOverviewError).not.toContain('interface CompanyOverviewErrorProps');

    expect(companyOverviewSection).toContain("from '../../model/ui-types';");
    expect(companyOverviewSection).not.toContain('interface CompanyTabItem');
    expect(companyOverviewSection).not.toContain('interface CompanyOverviewSectionProps');

    expect(companyMemberEditDialog).toContain("from '../../model/ui-types';");
    expect(companyMemberEditDialog).not.toContain('export interface CompanyMemberEditDialogProps');

    expect(companyOverviewShell).toContain("from '../model/ui-types';");
    expect(companyOverviewShell).not.toContain('export type CompanyOverviewShellProps =');
  });
});
