import {
  getSupportRequestFileTooLargeMessage,
  isSupportRequestFileTooLarge,
  normalizeSupportRequestFileRejectMessage,
  pickSupportRequestFile,
  resolveSupportRequestPosition,
} from '@/features/help-center/model/modules/support-request-helpers';

const createMockFile = (name: string, size: number): File =>
  ({
    name,
    size,
    lastModified: 0,
  }) as File;

describe('help-center support request helpers', () => {
  it('prefers trimmed user position from profile', () => {
    const translate = jest.fn((key: string) => key);

    expect(resolveSupportRequestPosition('  QA Lead  ', translate)).toBe('QA Lead');
    expect(translate).not.toHaveBeenCalled();
  });

  it('falls back to translated default position when profile spec is empty', () => {
    const translate = jest.fn((key: string) => `tr:${key}`);

    expect(resolveSupportRequestPosition('   ', translate)).toBe('tr:help-center:form.position_default');
    expect(translate).toHaveBeenCalledWith('help-center:form.position_default', {
      defaultValue: 'Не указано',
    });
  });

  it('picks only the first file for single-file support request flow', () => {
    const firstFile = createMockFile('first.txt', 1024);
    const secondFile = createMockFile('second.txt', 2048);

    expect(pickSupportRequestFile([firstFile, secondFile])).toBe(firstFile);
    expect(pickSupportRequestFile([])).toBeNull();
  });

  it('checks file size limit by bytes', () => {
    const file = createMockFile('report.pdf', 2 * 1024 * 1024);

    expect(isSupportRequestFileTooLarge(file, 1024 * 1024)).toBe(true);
    expect(isSupportRequestFileTooLarge(file, 3 * 1024 * 1024)).toBe(false);
  });

  it('builds translated "file too large" message with max size context', () => {
    const translate = jest.fn((key: string) => `tr:${key}`);

    expect(getSupportRequestFileTooLargeMessage(50, translate)).toBe('tr:help-center:validation.file_too_large');
    expect(translate).toHaveBeenCalledWith('help-center:validation.file_too_large', {
      size: 50,
      defaultValue: 'Файл не должен превышать 50 Мб',
    });
  });

  it('normalizes reject messages for known and fallback cases', () => {
    const translate = jest.fn((key: string) => `tr:${key}`);

    expect(normalizeSupportRequestFileRejectMessage('File too large', 50, translate)).toBe(
      'tr:help-center:validation.file_too_large',
    );
    expect(normalizeSupportRequestFileRejectMessage('unsupported extension', 50, translate)).toBe(
      'unsupported extension',
    );
    expect(normalizeSupportRequestFileRejectMessage('', 50, translate)).toBe(
      'tr:help-center:validation.invalid_file_default',
    );
  });
});
