import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const helpCenterRoot = path.resolve(repoRoot, 'src/features/help-center');
const helpCenterPageRoot = path.resolve(repoRoot, 'src/pages/dashboard/help-center');
const helpCenterPageAdapterPath = path.resolve(
  helpCenterPageRoot,
  'model/adapters/help-center-current-user.auth-adapter.ts',
);

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(targetPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(targetPath);
    }
  }

  return files;
};

describe('TASK-167 help-center stack integration contracts', () => {
  it('keeps dashboard route and sidebar wiring stable for /help-center', () => {
    const dashboardRoutes = readSource('src/app/providers/Router/routes/routes.tsx');
    const dashboardPagesIndex = readSource('src/pages/dashboard/index.ts');
    const layoutSidebar = readSource('src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx');

    expect(dashboardRoutes.source).toContain("path: '/help-center'");
    expect(dashboardRoutes.source).toContain('element: <HelpCenterPage />');
    expect(dashboardPagesIndex.source).toContain(
      "export const HelpCenterPage = lazy(() => import('./help-center/HelpCenterPage'));",
    );
    expect(layoutSidebar.source).toContain('createSidebarFooterActionHandler({');
    expect(layoutSidebar.source).toContain("navigate('/help-center');");
  });

  it('keeps page-level current user adapter and feature public API composition explicit', () => {
    const helpCenterPage = readSource('src/pages/dashboard/help-center/HelpCenterPage.tsx');

    expect(helpCenterPage.source).toContain("import { HelpCenterView } from '@/features/help-center';");
    expect(helpCenterPage.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(helpCenterPage.source).toContain('const { user } = useCurrentUser();');
    expect(helpCenterPage.source).toContain('const currentUser = user');
    expect(helpCenterPage.source).toContain('spec: user.spec ?? null,');
    expect(helpCenterPage.source).toContain('workEmail: user.email ?? null,');
    expect(helpCenterPage.source).toContain('companyId: user.company_id ?? null,');
    expect(helpCenterPage.source).toContain('return <HelpCenterView currentUser={currentUser} />;');
    expect(fs.existsSync(helpCenterPageAdapterPath)).toBe(false);
  });

  it('keeps help-center view and support modal orchestration aligned with S2 modules', () => {
    const helpCenterView = readSource('src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
    const supportModal = readSource('src/features/help-center/modules/SupportModal/SupportModal.tsx');
    const helpCenterStore = readSource('src/features/help-center/model/store.ts');
    const helpCenterSelectors = readSource('src/features/help-center/model/selectors.ts');
    const supportRequestForm = readSource('src/features/help-center/model/form/support-request-form.ts');
    const supportRequestFileState = readSource('src/features/help-center/model/modules/support-request-file-state.ts');
    const supportRequestMutations = readSource('src/features/help-center/model/mutations.ts');
    const supportRequestSubmit = readSource('src/features/help-center/model/submit.ts');

    expect(helpCenterView.source).toContain("import { HELP_CENTER_FAQ_TOPICS } from '../../model/constants/faq';");
    expect(helpCenterView.source).toContain('localizeHelpCenterFaqTopics(HELP_CENTER_FAQ_TOPICS, t)');
    expect(helpCenterView.source).toContain('filterHelpCenterFaqTopics(localizedTopics, searchValue)');
    expect(helpCenterView.source).toContain('const hasFaqResults = filteredTopics.length > 0;');
    expect(helpCenterView.source).toContain('<HelpCenterSearch value={searchValue} onValueChange={setSearchValue} />');
    expect(helpCenterView.source).toContain('const openSupport = useHelpCenterFlowStore(selectHelpCenterOpenSupport);');
    expect(helpCenterView.source).toContain('actions={<Button onClick={openSupport}>{t(\'header.contact\')}</Button>}');
    expect(helpCenterView.source).toContain('<SupportModal currentUser={currentUser} />');
    expect(helpCenterView.source).not.toContain('useHelpCenterFaq');
    expect(helpCenterView.source).not.toContain('useIsMobile');
    expect(helpCenterView.source).not.toContain('if (isMobile && isSupportOpen) {');

    expect(supportModal.source).toContain("import { SupportModalForm } from './SupportModalForm';");
    expect(supportModal.source).toContain("import { useSupportRequestMutation } from '../../model/mutations';");
    expect(supportModal.source).toContain("import { prepareSupportRequestMutationRequest } from '../../model/submit';");
    expect(supportModal.source).toContain('const closeSupport = useHelpCenterFlowStore(selectHelpCenterCloseSupport);');
    expect(supportModal.source).toContain('const { form, handleFileChange, handleFileReject, resetSupportRequestForm } = useSupportRequestForm();');
    expect(supportModal.source).toContain('const isMobile = useIsMobile();');
    expect(supportModal.source).toContain('<Dialog open={isSupportOpen} onOpenChange={handleOpenChange}>');
    expect(supportModal.source).toContain('top-0 left-0 h-dvh w-screen max-h-none max-w-none');
    expect(supportModal.source).not.toContain('useSupportRequest');
    expect(supportModal.source).not.toContain('supportEntryPoint');

    expect(helpCenterStore.source).toContain('export const useHelpCenterFlowStore = create<HelpCenterFlowState>');
    expect(helpCenterStore.source).toContain('isSupportOpen: boolean;');
    expect(helpCenterStore.source).toContain('openSupport: () => void;');
    expect(helpCenterStore.source).not.toContain('file:');
    expect(helpCenterStore.source).not.toContain('files:');
    expect(helpCenterStore.source).not.toContain('content:');
    expect(helpCenterStore.source).not.toContain('tema:');
    expect(helpCenterStore.source).not.toContain('position:');
    expect(helpCenterStore.source).not.toContain('isSubmitting:');
    expect(helpCenterSelectors.source).toContain('selectHelpCenterIsSupportOpen');
    expect(helpCenterSelectors.source).toContain('selectHelpCenterCloseSupport');

    expect(supportRequestForm.source).toContain('export const supportRequestFormSchema');
    expect(supportRequestForm.source).toContain('export const supportRequestFormDefaultValues');
    expect(supportRequestForm.source).toContain('resolveSupportRequestFileChange({');
    expect(supportRequestForm.source).toContain('resetSupportRequestForm');

    expect(supportRequestFileState.source).toContain('export const resolveSupportRequestFileChange');
    expect(supportRequestFileState.source).toContain('pickSupportRequestFile(files)');
    expect(supportRequestMutations.source).toContain('export const useSupportRequestMutation');
    expect(supportRequestSubmit.source).toContain('export const prepareSupportRequestMutationRequest');
    expect(supportRequestSubmit.source).toContain('SupportRequestTransportSchema.parse');
  });

  it('keeps support transport/form contracts and public feature exports stable', () => {
    const supportRequestMutations = readSource('src/features/help-center/model/mutations.ts');
    const supportRequestSubmit = readSource('src/features/help-center/model/submit.ts');
    const supportForm = readSource('src/features/help-center/model/form/support-request-form.ts');
    const supportModalForm = readSource('src/features/help-center/modules/SupportModal/SupportModalForm.tsx');
    const helpCenterIndex = readSource('src/features/help-center/index.ts');

    expect(supportRequestMutations.source).toContain('export const useSupportRequestMutation');
    expect(supportRequestMutations.source).toContain("import { usePostApiV1Ticket } from '@/shared/api/kubb';");
    expect(supportRequestMutations.source).not.toContain('work_email:');

    expect(supportRequestSubmit.source).toContain('export const prepareSupportRequestMutationRequest');
    expect(supportRequestSubmit.source).toContain('files: values.file ? [values.file] : null,');
    expect(supportRequestSubmit.source).toContain("work_email: currentUser?.workEmail ?? '',");
    expect(supportRequestSubmit.source).toContain("company: currentUser?.companyId ?? '',");

    expect(supportForm.source).toContain("import { bodyTicketRoutingRouterTicketSchema } from '@/shared/api/kubb';");
    expect(supportForm.source).toContain('const supportRequestTransportFieldsSchema = bodyTicketRoutingRouterTicketSchema.pick({');
    expect(supportForm.source).toContain('export const SupportRequestTransportSchema = bodyTicketRoutingRouterTicketSchema;');
    expect(supportForm.source).toContain('file: supportRequestSingleFileSchema,');

    expect(supportModalForm.source).toContain('<FileUpload');
    expect(supportModalForm.source).toContain('multiple={false}');
    expect(supportModalForm.source).toContain('maxSize={SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES}');
    expect(supportModalForm.source).toContain('disabled={isSubmitting}');

    expect(helpCenterIndex.source).toContain("export { HelpCenterView } from './modules/HelpCenterView/HelpCenterView';");
    expect(helpCenterIndex.source).not.toContain('SupportModal');
    expect(helpCenterIndex.source).not.toContain('HelpCenterCurrentUser');
    expect(helpCenterIndex.source).not.toContain('HELP_CENTER_FAQ_TOPICS');
    expect(helpCenterIndex.source).not.toContain('useSupportRequestForm');
    expect(helpCenterIndex.source).not.toContain('useHelpCenterFlowStore');
    expect(helpCenterIndex.source).not.toContain('useSupportRequestMutation');
    expect(helpCenterIndex.source).not.toContain('prepareSupportRequestMutationRequest');
  });

  it('keeps auth coupling isolated to the page entrypoint and out of feature runtime', () => {
    const forbiddenPattern = /from ['"]@\/features\/auth(?:['"]|\/)/;

    const featureViolations = collectSourceFiles(helpCenterRoot)
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    const pageFiles = collectSourceFiles(helpCenterPageRoot);
    const pageViolations = pageFiles
      .filter((filePath) => filePath !== path.resolve(helpCenterPageRoot, 'HelpCenterPage.tsx'))
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(featureViolations).toEqual([]);
    expect(pageViolations).toEqual([]);
  });
});
