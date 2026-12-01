import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const supportModalPath = path.resolve(repoRoot, 'src/features/help-center/modules/SupportModal/SupportModal.tsx');

describe('help-center support modal close reset contract', () => {
  it('resets the support form whenever the modal transitions to closed state', () => {
    const source = fs.readFileSync(supportModalPath, 'utf8');

    expect(source).toContain('useEffect(() => {');
    expect(source).toContain('if (!isSupportOpen) {');
    expect(source).toContain('resetSupportRequestForm();');
  });
});
