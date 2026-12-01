import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-246 help-center RHF form boundary', () => {
  it('keeps a single dedicated form module with schema, defaults and RHF handlers', () => {
    const supportRequestForm = readSource('src/features/help-center/model/form/support-request-form.ts');

    expect(supportRequestForm).toContain('export const supportRequestFormSchema');
    expect(supportRequestForm).toContain('export const supportRequestFormDefaultValues');
    expect(supportRequestForm).toContain('useForm<SupportRequestFormValues>({');
    expect(supportRequestForm).toContain('defaultValues: supportRequestFormDefaultValues,');
    expect(supportRequestForm).toContain("mode: 'onSubmit'");
    expect(supportRequestForm).toContain("reValidateMode: 'onBlur'");
    expect(supportRequestForm).toContain('resetSupportRequestForm');
    expect(supportRequestForm).not.toContain('createFormControl');
    expect(supportRequestForm).not.toContain("watch('file')");
  });

  it('removes legacy hook fan-out and keeps submit preparation in dedicated boundary files', () => {
    const supportModal = readSource('src/features/help-center/modules/SupportModal/SupportModal.tsx');
    const supportSubmit = readSource('src/features/help-center/model/submit.ts');

    expect(supportModal).toContain('useSupportRequestForm();');
    expect(supportModal).toContain('prepareSupportRequestMutationRequest({ values, currentUser, defaultPosition })');
    expect(supportModal).not.toContain('useSupportRequest({');

    expect(supportSubmit).toContain('export const prepareSupportRequestMutationRequest');
    expect(supportSubmit).toContain('position: resolveSupportRequestPosition(currentUser, defaultPosition),');
    expect(supportSubmit).toContain('files: values.file ? [values.file] : null,');
  });

  it('uses register for native textarea while keeping Controller only for controlled select', () => {
    const supportModalForm = readSource('src/features/help-center/modules/SupportModal/SupportModalForm.tsx');

    expect(supportModalForm).toContain("{...register('content')}");
    expect(supportModalForm).toContain('<Controller');
    expect(supportModalForm).toContain('name="tema"');
    expect(supportModalForm).not.toContain('name="content"');
  });
});
