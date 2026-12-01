import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../..');
const uploadMeetingIndexFile = path.resolve(repoRoot, 'src/features/upload-meeting/index.ts');
const meetingsUploadAdapterFile = path.resolve(
  repoRoot,
  'src/features/meetings/media/use-upload-meeting-file.ts',
);

describe('TASK-078 upload-meeting public API boundary', () => {
  test('upload-meeting public API exports upload hook contract', () => {
    const source = fs.readFileSync(uploadMeetingIndexFile, 'utf8');

    expect(source).toContain('useUploadMeetingFile');
    expect(source).toContain('type UploadMeetingFileOptions');
  });

  test('meetings upload adapter imports from upload-meeting public API only', () => {
    const source = fs.readFileSync(meetingsUploadAdapterFile, 'utf8');

    expect(source).toContain("from '@/features/upload-meeting';");
    expect(source).not.toContain("from '@/features/upload-meeting/model/api/use-upload-meeting-file'");
  });
});
