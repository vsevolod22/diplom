import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const uploadMeetingRoot = path.resolve(repoRoot, 'src/features/upload-meeting');
const uploadMeetingHookPath = path.resolve(uploadMeetingRoot, 'model/api/use-upload-meeting-file.ts');
const uploadMeetingErrorModulePath = path.resolve(
  uploadMeetingRoot,
  'model/modules/upload-meeting-file-error.ts',
);

const collectUploadMeetingSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectUploadMeetingSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx'))) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-096 upload-meeting boundary contracts', () => {
  it('upload-meeting has no deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!upload-meeting\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = collectUploadMeetingSourceFiles(uploadMeetingRoot);

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('upload-meeting error mapping relies on local upload error formatter adapter', () => {
    const hookSource = fs.readFileSync(uploadMeetingHookPath, 'utf8');
    const errorModuleSource = fs.readFileSync(uploadMeetingErrorModulePath, 'utf8');

    expect(hookSource).toContain("from '../modules/upload-meeting-file-error';");
    expect(errorModuleSource).toContain(
      "import { formatUploadMeetingErrorMessage } from '../api/format-upload-meeting-error';",
    );
    expect(errorModuleSource).not.toContain(
      "import { formatErrorMessage } from '@/features/auth/model/api/utils/format-error';",
    );
  });
});
