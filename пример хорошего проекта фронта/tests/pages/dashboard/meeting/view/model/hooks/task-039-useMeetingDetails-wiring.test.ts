import fs from 'node:fs';
import path from 'node:path';

describe('TASK-039 useMeetingDetails wiring', () => {
  it('uses typed normalizer for company id and removes legacy cast', () => {
    const filePath = path.resolve(
      process.cwd(),
      'src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts',
    );
    const source = fs.readFileSync(filePath, 'utf8');
    const token = ['a', 'n', 'y'].join('');

    expect(source.includes('normalizeMeetingAccess(payload)')).toBe(true);
    expect(source.includes('const { companyId } = normalizeMeetingAccess(payload);')).toBe(true);
    expect(source.includes(`as ${token}`)).toBe(false);
  });
});
