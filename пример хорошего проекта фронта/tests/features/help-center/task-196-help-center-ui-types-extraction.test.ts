import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');

const readSource = (relativePath: string): string => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return fs.readFileSync(absolutePath, 'utf8');
};

describe('TASK-196 help-center UI type extraction contracts', () => {
  it('keeps small prop contracts colocated inside owner components without extra type shims', () => {
    const helpCenterViewSource = readSource('src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
    const supportModalSource = readSource('src/features/help-center/modules/SupportModal/SupportModal.tsx');
    const supportModalFormSource = readSource('src/features/help-center/modules/SupportModal/SupportModalForm.tsx');
    const faqAccordionSource = readSource('src/features/help-center/ui/FAQAccordion/FAQAccordion.tsx');
    const helpCenterSearchSource = readSource('src/features/help-center/ui/HelpCenterSearch/HelpCenterSearch.tsx');

    expect(helpCenterViewSource).toContain('interface HelpCenterViewProps {');
    expect(helpCenterViewSource).not.toContain("from './types';");

    expect(supportModalSource).toContain('interface SupportModalProps {');
    expect(supportModalSource).not.toContain("from './types';");

    expect(supportModalFormSource).toContain('interface SupportModalFormProps {');
    expect(supportModalFormSource).not.toContain("from './types';");
    expect(supportModalFormSource).not.toContain('ReturnType<typeof useSupportRequest>');

    expect(faqAccordionSource).toContain('interface FAQAccordionProps {');
    expect(faqAccordionSource).not.toContain("from './types';");

    expect(helpCenterSearchSource).toContain('interface HelpCenterSearchProps {');
    expect(helpCenterSearchSource).not.toContain("from './types';");
  });

  it('removes stale local type-only files that added no ownership value', () => {
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/help-center/modules/HelpCenterView/types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/help-center/modules/SupportModal/types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/help-center/ui/FAQAccordion/types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/help-center/ui/HelpCenterSearch/types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/help-center/ui/SupportFileUpload/types.ts'))).toBe(false);
  });

  it('removes dead HelpCenterHeader surface when it has no runtime consumers', () => {
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/help-center/ui/HelpCenterHeader/HelpCenterHeader.tsx'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/help-center/ui/HelpCenterHeader/types.ts'))).toBe(false);
  });
});
