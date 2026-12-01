import {
  resolveSupportRequestFileChange,
  resolveSupportRequestFileRejectMessage,
} from '@/features/help-center/model/modules/support-request-file-state';

const createMockFile = (name: string, size: number): File =>
  ({
    name,
    size,
    lastModified: 0,
  }) as File;

describe('help-center support request file state', () => {
  it('returns all files when they satisfy size limit', () => {
    const firstFile = createMockFile('first.txt', 128);
    const secondFile = createMockFile('second.txt', 256);

    const result = resolveSupportRequestFileChange({
      files: [firstFile, secondFile],
      maxAttachmentSizeBytes: 1024,
    });

    expect(result).toEqual({
      nextFiles: [firstFile, secondFile],
      errorMessageKey: null,
    });
  });

  it('returns empty state when no files were provided', () => {
    const result = resolveSupportRequestFileChange({
      files: [],
      maxAttachmentSizeBytes: 1024,
    });

    expect(result).toEqual({
      nextFiles: [],
      errorMessageKey: null,
    });
  });

  it('filters oversized files and returns an error key when at least one file exceeds max size', () => {
    const validFile = createMockFile('report.pdf', 2 * 1024 * 1024);
    const oversizedFile = createMockFile('archive.zip', 6 * 1024 * 1024);

    const result = resolveSupportRequestFileChange({
      files: [validFile, oversizedFile],
      maxAttachmentSizeBytes: 5 * 1024 * 1024,
    });

    expect(result).toEqual({
      nextFiles: [validFile],
      errorMessageKey: 'validation.file_too_large',
    });
  });

  it('normalizes shared file reject messages to form error keys', () => {
    expect(resolveSupportRequestFileRejectMessage('File too large')).toBe('validation.file_too_large');
    expect(resolveSupportRequestFileRejectMessage('File type not accepted')).toBe(
      'validation.invalid_file_default',
    );
    expect(resolveSupportRequestFileRejectMessage('validation.custom_file_error')).toBe(
      'validation.custom_file_error',
    );
    expect(resolveSupportRequestFileRejectMessage('unsupported extension')).toBe(
      'validation.invalid_file_default',
    );
    expect(resolveSupportRequestFileRejectMessage('')).toBe('validation.invalid_file_default');
  });
});
