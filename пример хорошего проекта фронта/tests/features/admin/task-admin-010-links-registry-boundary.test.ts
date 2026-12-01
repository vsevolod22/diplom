import fs from 'node:fs';
import path from 'node:path';

const screenPath = path.join(process.cwd(), 'src/features/admin/links/AdminLinksScreen.tsx');
const filtersFormPath = path.join(process.cwd(), 'src/features/admin/links/ui/AdminLinksFiltersForm.tsx');
const queriesPath = path.join(process.cwd(), 'src/features/admin/links/queries.ts');
const storePath = path.join(process.cwd(), 'src/features/admin/links/store.ts');
const apiPath = path.join(process.cwd(), 'src/features/admin/links/api.ts');
const pagePath = path.join(process.cwd(), 'src/pages/admin/links/AdminLinksPage.tsx');

describe('TASK-ADMIN-010 links registry boundary', () => {
  it('keeps the route layer thin and assembles the registry inside the admin links feature', () => {
    const pageSource = fs.readFileSync(pagePath, 'utf8');
    const screenSource = fs.readFileSync(screenPath, 'utf8');

    expect(pageSource).toContain("import { AdminLinksScreen } from '@/features/admin';");
    expect(pageSource).toContain('const AdminLinksPage = () => <AdminLinksScreen />;');
    expect(screenSource).toContain('AdminWorkspaceScreen');
    expect(screenSource).toContain('useAdminLinksRegistryQuery');
    expect(screenSource).not.toContain('@/features/company');
    expect(screenSource).not.toContain('@/features/help-center');
  });

  it('keeps filters on RHF and committed query-driving state in Zustand', () => {
    const formSource = fs.readFileSync(filtersFormPath, 'utf8');
    const storeSource = fs.readFileSync(storePath, 'utf8');
    const queriesSource = fs.readFileSync(queriesPath, 'utf8');

    expect(formSource).toContain('resolver: zodResolver(adminLinksRegistryFiltersSchema)');
    expect(formSource).toContain('defaultValues: value');
    expect(formSource).toContain('onSubmit={handleSubmit(onSubmit)}');
    expect(storeSource).toContain('committedFilters: adminLinksRegistryDefaultFilters');
    expect(queriesSource).toContain("queryKey: ['admin', 'links', 'registry', filters]");
  });

  it('keeps the temporary registry fixture inside the explicit boundary owner, not the screen', () => {
    const apiSource = fs.readFileSync(apiPath, 'utf8');
    const screenSource = fs.readFileSync(screenPath, 'utf8');

    expect(apiSource).toContain('createInitialLinksRegistry');
    expect(apiSource).toContain('adminLinksBoundaryOwner');
    expect(screenSource).not.toContain('createInitialLinksRegistry');
    expect(screenSource).not.toContain('https://ops.autobrief.example');
  });
});
