import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const flowStorePath = path.resolve(repoRoot, 'src/features/help-center/model/store.ts');
const selectorsPath = path.resolve(repoRoot, 'src/features/help-center/model/selectors.ts');
const helpCenterViewPath = path.resolve(repoRoot, 'src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
const supportModalPath = path.resolve(repoRoot, 'src/features/help-center/modules/SupportModal/SupportModal.tsx');

describe('TASK-242 help-center flow store contracts', () => {
  it('keeps a small feature-local store for support flow only', () => {
    const source = fs.readFileSync(flowStorePath, 'utf8');

    expect(source).toContain("import { create } from 'zustand';");
    expect(source).toContain('export interface HelpCenterFlowState {');
    expect(source).toContain('isSupportOpen: boolean;');
    expect(source).toContain('openSupport: () => void;');
    expect(source).toContain('closeSupport: () => void;');
    expect(source).toContain('export const useHelpCenterFlowStore = create<HelpCenterFlowState>');
    expect(source).not.toContain('supportEntryPoint');

    for (const forbiddenField of ['tema', 'content', 'position', 'file', 'files', 'isSubmitting']) {
      expect(source).not.toContain(forbiddenField);
    }
  });

  it('exposes narrow selectors for support flow reads and actions', () => {
    const source = fs.readFileSync(selectorsPath, 'utf8');

    expect(source).toContain('selectHelpCenterIsSupportOpen');
    expect(source).toContain('selectHelpCenterOpenSupport');
    expect(source).toContain('selectHelpCenterCloseSupport');
  });

  it('routes support open/close orchestration through the flow store', () => {
    const helpCenterViewSource = fs.readFileSync(helpCenterViewPath, 'utf8');
    const supportModalSource = fs.readFileSync(supportModalPath, 'utf8');

    expect(helpCenterViewSource).toContain("import { useHelpCenterFlowStore } from '../../model/store';");
    expect(helpCenterViewSource).toContain('const openSupport = useHelpCenterFlowStore(selectHelpCenterOpenSupport);');
    expect(helpCenterViewSource).toContain('const closeSupport = useHelpCenterFlowStore(selectHelpCenterCloseSupport);');
    expect(helpCenterViewSource).toContain("actions={<Button onClick={openSupport}>{t('header.contact')}</Button>}");
    expect(helpCenterViewSource).toContain('<SupportModal currentUser={currentUser} />');
    expect(helpCenterViewSource).not.toContain('useIsMobile');
    expect(helpCenterViewSource).not.toContain('selectHelpCenterIsSupportOpen');
    expect(helpCenterViewSource).not.toContain('if (isMobile && isSupportOpen) {');
    expect(helpCenterViewSource).not.toContain('const [isSupportOpen, setSupportOpen] = useState(false);');

    expect(supportModalSource).toContain("import { useHelpCenterFlowStore } from '../../model/store';");
    expect(supportModalSource).toContain('const isSupportOpen = useHelpCenterFlowStore(selectHelpCenterIsSupportOpen);');
    expect(supportModalSource).toContain('const closeSupport = useHelpCenterFlowStore(selectHelpCenterCloseSupport);');
    expect(supportModalSource).toContain('const isMobile = useIsMobile();');
    expect(supportModalSource).toContain('onBack={closeSupport}');
    expect(supportModalSource).toContain('<Dialog open={isSupportOpen} onOpenChange={handleOpenChange}>');
    expect(supportModalSource).toContain('top-0 left-0 h-dvh w-screen max-h-none max-w-none');
    expect(supportModalSource).not.toContain('supportEntryPoint');
  });
});
