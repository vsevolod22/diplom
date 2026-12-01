import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const helpCenterRoot = path.resolve(repoRoot, 'src/features/help-center');

const supportRequestFormPath = path.resolve(helpCenterRoot, 'model/form/support-request-form.ts');
const supportRequestMutationsPath = path.resolve(helpCenterRoot, 'model/mutations.ts');
const supportRequestSubmitPath = path.resolve(helpCenterRoot, 'model/submit.ts');
const supportRequestFileStatePath = path.resolve(helpCenterRoot, 'model/modules/support-request-file-state.ts');
const supportFileUploadPath = path.resolve(helpCenterRoot, 'ui/SupportFileUpload/SupportFileUpload.tsx');

describe('TASK-166 help-center stack internal decomposition contracts', () => {
  it('support request keeps form/file ownership in a dedicated form module', () => {
    const formSource = fs.readFileSync(supportRequestFormPath, 'utf8');

    expect(formSource).toContain("from '../modules/support-request-file-state';");
    expect(formSource).toContain('resolveSupportRequestFileChange({');
    expect(formSource).toContain('resolveSupportRequestFileRejectMessage(message)');
    expect(formSource).toContain('useForm<SupportRequestFormValues>({');
    expect(formSource).not.toContain("watch('file')");
  });

  it('support-request-file-state centralizes file selection and validation', () => {
    const source = fs.readFileSync(supportRequestFileStatePath, 'utf8');

    expect(source).toContain('export const resolveSupportRequestFileChange');
    expect(source).toContain('pickSupportRequestFile(files)');
    expect(source).toContain('export const resolveSupportRequestFileRejectMessage');
    expect(source).toContain('normalizeSupportRequestFileRejectMessageKey(message)');
  });

  it('submit and mutation boundaries stay thin and transport-focused', () => {
    const mutationsSource = fs.readFileSync(supportRequestMutationsPath, 'utf8');
    const submitSource = fs.readFileSync(supportRequestSubmitPath, 'utf8');

    expect(mutationsSource).toContain('export const useSupportRequestMutation');
    expect(mutationsSource).toContain("import { usePostApiV1Ticket } from '@/shared/api/kubb';");

    expect(submitSource).toContain('export const prepareSupportRequestMutationRequest');
    expect(submitSource).toContain('files: values.file ? [values.file] : null,');
    expect(submitSource).toContain("work_email: currentUser?.workEmail ?? '',");
    expect(submitSource).toContain("company: currentUser?.companyId ?? '',");
    expect(submitSource).toContain('SupportRequestTransportSchema.parse');
  });

  it('keeps support file upload props colocated without extra type files', () => {
    const supportFileUploadSource = fs.readFileSync(supportFileUploadPath, 'utf8');

    expect(supportFileUploadSource).toContain('interface SupportFileUploadProps {');
    expect(supportFileUploadSource).toContain('SupportFileUploadProps');
    expect(supportFileUploadSource).not.toContain("from './types';");
  });
});
