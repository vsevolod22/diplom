import fs from 'node:fs';
import path from 'node:path';

const adminPagePath = path.join(
  process.cwd(),
  'src/pages/admin/companies/detail/AdminCompanyDetailsPage.tsx',
);
const adminScreenPath = path.join(
  process.cwd(),
  'src/features/admin/companies/crud/AdminCompanyDetailsScreen.tsx',
);
const adminQueriesPath = path.join(process.cwd(), 'src/features/admin/companies/detail/queries.ts');
const adminFilterFormPath = path.join(process.cwd(), 'src/features/admin/companies/detail/form.tsx');

describe('TASK-ADMIN-007 company detail workspace', () => {
  it('keeps the page layer as a thin route wrapper', () => {
    const source = fs.readFileSync(adminPagePath, 'utf8');

    expect(source).toContain("import { useParams } from 'react-router-dom';");
    expect(source).toContain("return <AdminCompanyDetailsScreen companyId={companyId ?? ''} />;");
    expect(source).not.toContain('useQuery(');
    expect(source).not.toContain('useForm(');
    expect(source).not.toContain('create(');
  });

  it('assembles bounded detail sections inside the feature entry', () => {
    const source = fs.readFileSync(adminScreenPath, 'utf8');

    expect(source).toContain(
      "import { AdminCompanyAnalyticsSection } from '../detail/ui/AdminCompanyAnalyticsSection';",
    );
    expect(source).toContain(
      "import { AdminCompanyParticipantsSection } from '../detail/ui/AdminCompanyParticipantsSection';",
    );
    expect(source).toContain(
      "import { AdminCompanyOperationsSection } from '../detail/ui/AdminCompanyOperationsSection';",
    );
    expect(source).toContain('<AdminCompanyAnalyticsSection companyId={company.id} />');
    expect(source).toContain('<AdminCompanyParticipantsSection company={company} />');
    expect(source).toContain('<AdminCompanyOperationsSection companyId={company.id} />');
    expect(source).not.toContain('@/features/company');
    expect(source).not.toContain('@/features/help-center');
  });

  it('keeps query ownership on TanStack Query and generated company-user contracts', () => {
    const source = fs.readFileSync(adminQueriesPath, 'utf8');

    expect(source).toContain('getApiV1CompanyUserCompanyIdQueryOptions');
    expect(source).toContain('useGetApiV1CompanyUserCompanyId');
    expect(source).toContain('queryOptions');
    expect(source).toContain('useQuery');
    expect(source).not.toContain('@/features/company');
    expect(source).not.toContain('@/features/help-center');
    expect(source).not.toContain("from 'zustand'");
  });

  it('keeps the analytics period form on RHF + Zod instead of moving it into a store', () => {
    const source = fs.readFileSync(adminFilterFormPath, 'utf8');

    expect(source).toContain('resolver: zodResolver(adminCompanyAnalyticsFilterSchema)');
    expect(source).toContain('defaultValues: value');
    expect(source).not.toContain("from 'zustand'");
  });
});
