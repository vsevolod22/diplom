import fs from 'node:fs';
import path from 'node:path';

describe('TASK-039 mapMeetings wiring', () => {
  it('uses typed normalizer for access fields and removes legacy cast', () => {
    const filePath = path.resolve(process.cwd(), 'src/features/meetings/list/map-meeting.ts');
    const source = fs.readFileSync(filePath, 'utf8');
    const token = ['a', 'n', 'y'].join('');

    expect(source.includes('normalizeMeetingAccess(m)')).toBe(true);
    expect(source.includes('role, companyId')).toBe(true);
    expect(source.includes(`as ${token}`)).toBe(false);
  });
});
