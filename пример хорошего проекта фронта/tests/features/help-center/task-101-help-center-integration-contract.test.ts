import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const helpCenterRoot = path.resolve(repoRoot, 'src/features/help-center');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const collectHelpCenterSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectHelpCenterSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-101 help-center integration contracts on key pages', () => {
  it('dashboard routes and entries keep help-center page wiring stable', () => {
    const dashboardRoutes = readSource('src/app/providers/Router/routes/routes.tsx');
    const dashboardPagesIndex = readSource('src/pages/dashboard/index.ts');
    const helpCenterPage = readSource('src/pages/dashboard/help-center/HelpCenterPage.tsx');
    const layoutSidebar = readSource('src/app/providers/layout/LayoutSidebar/LayoutSidebar.tsx');

    expect(dashboardRoutes.source).toContain("path: '/help-center'");
    expect(dashboardRoutes.source).toContain('element: <HelpCenterPage />');
    expect(dashboardPagesIndex.source).toContain(
      "export const HelpCenterPage = lazy(() => import('./help-center/HelpCenterPage'));",
    );
    expect(helpCenterPage.source).toContain("import { HelpCenterView } from '@/features/help-center';");
    expect(helpCenterPage.source).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(helpCenterPage.source).toContain('const { user } = useCurrentUser();');
    expect(helpCenterPage.source).toContain('const currentUser = user');
    expect(helpCenterPage.source).toContain('spec: user.spec ?? null,');
    expect(helpCenterPage.source).toContain('workEmail: user.email ?? null,');
    expect(helpCenterPage.source).toContain('companyId: user.company_id ?? null,');
    expect(helpCenterPage.source).toContain('return <HelpCenterView currentUser={currentUser} />;');
    expect(layoutSidebar.source).toContain('createSidebarFooterActionHandler({');
    expect(layoutSidebar.source).toContain("navigate('/help-center');");
  });

  it('HelpCenterView keeps FAQ search/localization contracts and support modal entrypoint', () => {
    const helpCenterView = readSource('src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
    const helpCenterSelectors = readSource('src/features/help-center/model/selectors.ts');
    const helpCenterStore = readSource('src/features/help-center/model/store.ts');

    expect(helpCenterView.source).toContain("import { HELP_CENTER_FAQ_TOPICS } from '../../model/constants/faq';");
    expect(helpCenterView.source).toContain('localizeHelpCenterFaqTopics(HELP_CENTER_FAQ_TOPICS, t)');
    expect(helpCenterView.source).toContain('filterHelpCenterFaqTopics(localizedTopics, searchValue)');
    expect(helpCenterView.source).toContain('const hasFaqResults = filteredTopics.length > 0;');
    expect(helpCenterView.source).toContain('<HelpCenterSearch value={searchValue} onValueChange={setSearchValue} />');
    expect(helpCenterView.source).toContain('<FAQAccordion items={topic.items} emptyMessage={faqEmptyMessage} />');
    expect(helpCenterView.source).toContain('<FAQAccordion items={[]} emptyMessage={faqEmptyMessage} />');
    expect(helpCenterView.source).toContain('const openSupport = useHelpCenterFlowStore(selectHelpCenterOpenSupport);');
    expect(helpCenterView.source).toContain("actions={<Button onClick={openSupport}>{t('header.contact')}</Button>}");
    expect(helpCenterView.source).toContain('<SupportModal currentUser={currentUser} />');
    expect(helpCenterView.source).not.toContain('useHelpCenterFaq');
    expect(helpCenterView.source).not.toContain('useIsMobile');
    expect(helpCenterView.source).not.toContain('selectHelpCenterIsSupportOpen');
    expect(helpCenterView.source).not.toContain('if (isMobile && isSupportOpen) {');

    expect(helpCenterSelectors.source).toContain('selectHelpCenterIsSupportOpen');
    expect(helpCenterSelectors.source).toContain('selectHelpCenterOpenSupport');
    expect(helpCenterStore.source).toContain('isSupportOpen: boolean;');
    expect(helpCenterStore.source).toContain('openSupport: () => void;');
    expect(helpCenterStore.source).not.toContain('file:');
    expect(helpCenterStore.source).not.toContain('files:');
    expect(helpCenterStore.source).not.toContain('content:');
    expect(helpCenterStore.source).not.toContain('tema:');
    expect(helpCenterStore.source).not.toContain('position:');
    expect(helpCenterStore.source).not.toContain('isSubmitting:');
  });

  it('SupportModal keeps mobile/desktop shells and shared SupportModalForm delegation', () => {
    const supportModal = readSource('src/features/help-center/modules/SupportModal/SupportModal.tsx');

    expect(supportModal.source).toContain("import { SupportModalForm } from './SupportModalForm';");
    expect(supportModal.source).toContain("import { useSupportRequestMutation } from '../../model/mutations';");
    expect(supportModal.source).toContain("import { prepareSupportRequestMutationRequest } from '../../model/submit';");
    expect(supportModal.source).toContain('const closeSupport = useHelpCenterFlowStore(selectHelpCenterCloseSupport);');
    expect(supportModal.source).toContain('currentUser,');
    expect(supportModal.source).toContain('<SupportModalForm');
    expect(supportModal.source).toContain('const isMobile = useIsMobile();');
    expect(supportModal.source).toContain('<DashboardPageLayout>');
    expect(supportModal.source).toContain('<DashboardPageHeader');
    expect(supportModal.source).toContain('<Dialog open={isSupportOpen} onOpenChange={handleOpenChange}>');
    expect(supportModal.source).toContain('<DialogContent');
    expect(supportModal.source).toContain('top-0 left-0 h-dvh w-screen max-h-none max-w-none');
    expect(supportModal.source).not.toContain('useSupportRequest');
    expect(supportModal.source).not.toContain('supportEntryPoint');
  });

  it('support request form and submit boundaries keep single submit pipeline contracts', () => {
    const supportRequestForm = readSource('src/features/help-center/model/form/support-request-form.ts');
    const supportRequestFileState = readSource('src/features/help-center/model/modules/support-request-file-state.ts');
    const supportRequestMutations = readSource('src/features/help-center/model/mutations.ts');
    const supportRequestSubmit = readSource('src/features/help-center/model/submit.ts');

    expect(supportRequestForm.source).toContain('useForm<SupportRequestFormValues>({');
    expect(supportRequestForm.source).toContain("from '../modules/support-request-file-state';");
    expect(supportRequestForm.source).toContain('resolveSupportRequestFileChange({');
    expect(supportRequestForm.source).toContain('resolveSupportRequestFileRejectMessage(message)');
    expect(supportRequestForm.source).not.toContain("watch('file')");
    expect(supportRequestForm.source).not.toContain("watch('position')");

    expect(supportRequestFileState.source).toContain('resolveSupportRequestFileChange');
    expect(supportRequestFileState.source).toContain('pickSupportRequestFile(files)');
    expect(supportRequestFileState.source).toContain('resolveSupportRequestFileRejectMessage');

    expect(supportRequestMutations.source).toContain('export const useSupportRequestMutation');
    expect(supportRequestMutations.source).toContain("import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';");

    expect(supportRequestSubmit.source).toContain('export const prepareSupportRequestMutationRequest');
    expect(supportRequestSubmit.source).toContain("work_email: currentUser?.workEmail ?? '',");
    expect(supportRequestSubmit.source).toContain("company: currentUser?.companyId ?? '',");
    expect(supportRequestSubmit.source).toContain('files: values.file ? [values.file] : null,');
  });

  it('form/upload modules keep validation boundaries and no foreign deep imports', () => {
    const supportModalForm = readSource('src/features/help-center/modules/SupportModal/SupportModalForm.tsx');
    const supportForm = readSource('src/features/help-center/model/form/support-request-form.ts');
    const supportFileUpload = readSource('src/features/help-center/ui/SupportFileUpload/SupportFileUpload.tsx');
    const helpCenterIndex = readSource('src/features/help-center/index.ts');

    expect(supportModalForm.source).toContain('<FileUpload');
    expect(supportModalForm.source).toContain('multiple={false}');
    expect(supportModalForm.source).toContain('maxSize={SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES}');
    expect(supportModalForm.source).toContain('onFileReject={onFileReject}');
    expect(supportModalForm.source).toContain('HELP_CENTER_TOPIC_OPTIONS.map');
    expect(supportModalForm.source).toContain("{...register('content')}");
    expect(supportModalForm.source).not.toContain('name="content"');
    expect(supportModalForm.source).toContain('disabled={isSubmitting}');

    expect(supportForm.source).toContain("import { bodyTicketRoutingRouterTicketSchema } from '@/shared/api/kubb';");
    expect(supportForm.source).toContain('const supportRequestTransportFieldsSchema = bodyTicketRoutingRouterTicketSchema.pick({');
    expect(supportForm.source).toContain('export const SupportRequestTransportSchema = bodyTicketRoutingRouterTicketSchema;');
    expect(supportForm.source).toContain('file: supportRequestSingleFileSchema,');
    expect(supportForm.source).toContain('file: null,');
    expect(supportForm.source).not.toContain('createFormControl');

    expect(supportFileUpload.source).toContain("import { cn, formatFileSize } from '@/shared/utils';");
    expect(supportFileUpload.source).toContain('formatFileSize(file.size)');
    expect(supportFileUpload.source).not.toContain("from '@/features/upload-meeting/model/utils'");

    expect(helpCenterIndex.source).toContain("export { HelpCenterView } from './modules/HelpCenterView/HelpCenterView';");
    expect(helpCenterIndex.source).not.toContain('SupportModal');
    expect(helpCenterIndex.source).not.toContain('HelpCenterCurrentUser');
    expect(helpCenterIndex.source).not.toContain('HELP_CENTER_FAQ_TOPICS');
    expect(helpCenterIndex.source).not.toContain('useSupportRequestForm');
    expect(helpCenterIndex.source).not.toContain('useHelpCenterFlowStore');
    expect(helpCenterIndex.source).not.toContain('useSupportRequestMutation');
    expect(helpCenterIndex.source).not.toContain('prepareSupportRequestMutationRequest');

    const forbiddenPattern = /from ['"]@\/features\/(?!help-center\b)[^'"]+\/(model|modules|ui|lib)\//;
    const violations = collectHelpCenterSourceFiles(helpCenterRoot)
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

    expect(violations).toEqual([]);
  });
});
