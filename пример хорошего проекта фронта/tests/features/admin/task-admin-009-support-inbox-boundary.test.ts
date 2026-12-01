import fs from 'node:fs';
import path from 'node:path';

const supportScreenPath = path.join(process.cwd(), 'src/features/admin/support/AdminSupportScreen.tsx');
const filtersFormPath = path.join(process.cwd(), 'src/features/admin/support/form.tsx');
const queriesPath = path.join(process.cwd(), 'src/features/admin/support/queries.ts');
const storePath = path.join(process.cwd(), 'src/features/admin/support/store.ts');
const detailCardPath = path.join(process.cwd(), 'src/features/admin/support/ui/AdminSupportTicketDetailCard.tsx');
const pagePath = path.join(process.cwd(), 'src/pages/admin/support/AdminSupportPage.tsx');

describe('TASK-ADMIN-009 support inbox boundary', () => {
  it('keeps the route layer thin and assembles the screen in the admin support feature', () => {
    const pageSource = fs.readFileSync(pagePath, 'utf8');
    const screenSource = fs.readFileSync(supportScreenPath, 'utf8');

    expect(pageSource).toContain("import { AdminSupportScreen } from '@/features/admin';");
    expect(pageSource).toContain('const AdminSupportPage = () => <AdminSupportScreen />;');
    expect(screenSource).toContain('AdminWorkspaceScreen');
    expect(screenSource).not.toContain("@/features/help-center");
  });

  it('keeps support filters on RHF and committed query-driving state in Zustand', () => {
    const formSource = fs.readFileSync(filtersFormPath, 'utf8');
    const storeSource = fs.readFileSync(storePath, 'utf8');
    const queriesSource = fs.readFileSync(queriesPath, 'utf8');

    expect(formSource).toContain('resolver: zodResolver(adminSupportFiltersSchema)');
    expect(formSource).toContain('defaultValues: value');
    expect(formSource).toContain('onSubmit={handleSubmit(onSubmit)}');
    expect(storeSource).toContain('committedFilters: adminSupportDefaultFilters');
    expect(storeSource).toContain('selectedTicketId: null');
    expect(queriesSource).toContain("queryKey: ['admin', 'support', 'tickets', filters]");
  });

  it('keeps detail and attachment actions inside admin-local support modules only', () => {
    const source = fs.readFileSync(detailCardPath, 'utf8');

    expect(source).toContain('download={attachment.file_name}');
    expect(source).toContain('target="_blank"');
    expect(source).not.toContain('@/features/help-center');
    expect(source).not.toContain('@/features/company');
  });
});
