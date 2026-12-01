import fs from 'node:fs';
import path from 'node:path';

const adminCrudFormPath = path.join(process.cwd(), 'src/features/admin/companies/crud/form.tsx');
const adminCrudDetailsPath = path.join(
  process.cwd(),
  'src/features/admin/companies/crud/AdminCompanyDetailsScreen.tsx',
);
const adminCrudMutationsPath = path.join(process.cwd(), 'src/features/admin/companies/crud/mutations.ts');

describe('TASK-ADMIN-006 company CRUD boundary', () => {
  it('keeps RHF + Zod ownership inside the admin CRUD form', () => {
    const source = fs.readFileSync(adminCrudFormPath, 'utf8');

    expect(source).toContain('resolver: zodResolver(adminCompanyFormSchema)');
    expect(source).toContain('defaultValues: value');
    expect(source).toContain('keepDirtyValues: true');
    expect(source).toContain('reset(mapCompanyDtoToAdminCompanyFormValues(savedCompany));');
    expect(source).not.toContain("from 'zustand'");
    expect(source).not.toContain('useAdminCompaniesRegistryStore');
  });

  it('reseeds edit baseline only from company snapshot changes', () => {
    const source = fs.readFileSync(adminCrudDetailsPath, 'utf8');

    expect(source).toContain("useMemo } from 'react';");
    expect(source).toContain('const companyFormValues = useMemo(() => {');
    expect(source).toContain('[company?.id, company?.title, company?.desc, company?.status]');
    expect(source).toContain('value={companyFormValues}');
  });

  it('keeps cache identity on generated company query keys', () => {
    const source = fs.readFileSync(adminCrudMutationsPath, 'utf8');

    expect(source).toContain('getApiV1CompanyCompanyIdQueryKey');
    expect(source).toContain('getApiV1CompanyQueryKey');
    expect(source).toContain('queryClient.setQueryData');
    expect(source).toContain('queryClient.invalidateQueries');
    expect(source).not.toContain('@/features/company');
    expect(source).not.toContain('@/features/help-center');
    expect(source).not.toContain('@/features/dashboard');
  });
});
