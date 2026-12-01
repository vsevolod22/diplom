import { formatFileSizeLabel } from '@/features/help-center/model/utils/format-file-size-label';

describe('help-center file size label formatter', () => {
  it('formats values in bytes when size is below 1KB', () => {
    expect(formatFileSizeLabel(500)).toBe('500 B');
  });

  it('formats values in KB when size is at least 1KB', () => {
    expect(formatFileSizeLabel(1024)).toBe('1 KB');
    expect(formatFileSizeLabel(1536)).toBe('2 KB');
  });

  it('formats values in MB when size is at least 1MB', () => {
    expect(formatFileSizeLabel(1024 * 1024)).toBe('1 MB');
    expect(formatFileSizeLabel(1572864)).toBe('2 MB');
  });
});
