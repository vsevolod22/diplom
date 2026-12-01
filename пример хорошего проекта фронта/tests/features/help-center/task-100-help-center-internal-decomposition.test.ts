import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const helpCenterRoot = path.resolve(repoRoot, 'src/features/help-center');

const helpCenterViewPath = path.resolve(helpCenterRoot, 'modules/HelpCenterView/HelpCenterView.tsx');
const supportModalPath = path.resolve(helpCenterRoot, 'modules/SupportModal/SupportModal.tsx');
const faqTopicsModulePath = path.resolve(helpCenterRoot, 'model/modules/help-center-faq-topics.ts');
const supportFileStateModulePath = path.resolve(helpCenterRoot, 'model/modules/support-request-file-state.ts');
const supportRequestFormPath = path.resolve(helpCenterRoot, 'model/form/support-request-form.ts');
const supportMutationsModulePath = path.resolve(helpCenterRoot, 'model/mutations.ts');
const supportSubmitModulePath = path.resolve(helpCenterRoot, 'model/submit.ts');
const supportModalFormPath = path.resolve(helpCenterRoot, 'modules/SupportModal/SupportModalForm.tsx');

describe('TASK-100 help-center internal decomposition contracts', () => {
  it('HelpCenterView delegates faq localization and filtering to model/modules', () => {
    const source = fs.readFileSync(helpCenterViewPath, 'utf8');

    expect(source).toContain("from '../../model/modules/help-center-faq-topics';");
    expect(source).toContain('localizeHelpCenterFaqTopics');
    expect(source).toContain('filterHelpCenterFaqTopics');
    expect(source).toContain('const hasFaqResults = filteredTopics.length > 0;');
    expect(source).not.toContain('const normalized = searchValue.trim().toLowerCase();');
    expect(source).not.toContain('title: t(topic.title),');
  });

  it('support form ownership lives in one dedicated form module instead of hook fan-out', () => {
    const formSource = fs.readFileSync(supportRequestFormPath, 'utf8');

    expect(formSource).toContain("import { zodResolver } from '@hookform/resolvers/zod';");
    expect(formSource).toContain('export const supportRequestFormSchema');
    expect(formSource).toContain('export const supportRequestFormDefaultValues');
    expect(formSource).toContain('useForm<SupportRequestFormValues>({');
    expect(formSource).toContain("mode: 'onSubmit'");
    expect(formSource).toContain("reValidateMode: 'onBlur'");
    expect(formSource).toContain('resolveSupportRequestFileChange({');
    expect(formSource).toContain('resolveSupportRequestFileRejectMessage(message)');
    expect(formSource).toContain('resetSupportRequestForm');
  });

  it('SupportModal uses extracted SupportModalForm ui submodule', () => {
    const source = fs.readFileSync(supportModalPath, 'utf8');

    expect(source).toContain("from './SupportModalForm';");
    expect(source).toContain("from '../../model/submit';");
    expect(source).toContain("from '../../model/mutations';");
    expect(source).toContain('<SupportModalForm');
    expect(source).not.toContain('useSupportRequest');
  });

  it('new modules expose reusable decomposition contracts', () => {
    const faqTopicsSource = fs.readFileSync(faqTopicsModulePath, 'utf8');
    const supportFileStateSource = fs.readFileSync(supportFileStateModulePath, 'utf8');
    const supportMutationsSource = fs.readFileSync(supportMutationsModulePath, 'utf8');
    const supportSubmitSource = fs.readFileSync(supportSubmitModulePath, 'utf8');
    const supportFormSource = fs.readFileSync(supportModalFormPath, 'utf8');

    expect(faqTopicsSource).toContain('export const localizeHelpCenterFaqTopics');
    expect(faqTopicsSource).toContain('export const filterHelpCenterFaqTopics');
    expect(supportFileStateSource).toContain('export const resolveSupportRequestFileChange');
    expect(supportFileStateSource).toContain('export const resolveSupportRequestFileRejectMessage');
    expect(supportMutationsSource).toContain('export const useSupportRequestMutation');
    expect(supportSubmitSource).toContain('export const prepareSupportRequestMutationRequest');
    expect(supportFormSource).toContain('export const SupportModalForm');
  });
});
