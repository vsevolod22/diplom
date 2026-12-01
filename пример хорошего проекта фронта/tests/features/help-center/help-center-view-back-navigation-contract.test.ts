import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const helpCenterViewPath = path.resolve(
  repoRoot,
  'src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx',
);

describe('help-center view back navigation contract', () => {
  it('uses shared same-origin referrer helper and falls back to home', () => {
    const source = fs.readFileSync(helpCenterViewPath, 'utf8');

    expect(source).toContain("import { hasSameOriginReferrer } from '@/shared/utils';");
    expect(source).toContain("const HELP_CENTER_FALLBACK_PATH = '/';");
    expect(source).toContain('window.history.length > 1 && hasSameOriginReferrer(document.referrer, window.location.origin)');
    expect(source).toContain('if (canNavigateBack) {');
    expect(source).toContain('navigate(-1);');
    expect(source).toContain('navigate(HELP_CENTER_FALLBACK_PATH);');
    expect(source).not.toContain('DASHBOARD_REFERRER_PREFIXES');
    expect(source).not.toContain('new URL(document.referrer, window.location.origin)');
  });
});
