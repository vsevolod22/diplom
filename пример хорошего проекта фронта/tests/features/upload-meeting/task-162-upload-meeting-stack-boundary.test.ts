import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const uploadMeetingRoot = path.resolve(repoRoot, 'src/features/upload-meeting');
const uploadMeetingPagesRoot = path.resolve(repoRoot, 'src/pages/dashboard/meeting/upload');

const uploadCurrentUserAdapterPath = path.resolve(
  uploadMeetingRoot,
  'model/adapters/upload-meeting-current-user.auth-adapter.ts',
);
const uploadSharedBoundaryPath = path.resolve(uploadMeetingRoot, 'model/shared-boundary.ts');
const uploadPipelinePath = path.resolve(uploadMeetingRoot, 'model/modules/upload-meeting-file-pipeline.ts');
const uploadFileErrorPath = path.resolve(uploadMeetingRoot, 'model/modules/upload-meeting-file-error.ts');
const uploadErrorFormatterPath = path.resolve(uploadMeetingRoot, 'model/api/format-upload-meeting-error.ts');
const uploadPageModelPath = path.resolve(
  uploadMeetingPagesRoot,
  'model/hooks/use-create-meetings-page-upload-model.ts',
);
const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const targetPath = path.resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(targetPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(targetPath);
    }
  }

  return files;
};

describe('TASK-162 upload meeting stack boundary contracts', () => {
  it('keeps shared API/i18n internals localized to the upload shared boundary', () => {
    const sourceFiles = [...collectSourceFiles(uploadMeetingRoot), ...collectSourceFiles(uploadMeetingPagesRoot)]
      .filter((filePath) => filePath !== uploadSharedBoundaryPath);

    const forbiddenLineMatchers = [
      "from '@/shared/api/request-client'",
      'from "@/shared/api/request-client"',
      "from '@/shared/config/i18n/i18n'",
      'from "@/shared/config/i18n/i18n"',
    ];

    const violations = sourceFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) =>
            forbiddenLineMatchers.some((pattern) => line.trim().includes(pattern)),
          )
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(sourceFiles).toContain(uploadPipelinePath);
    expect(sourceFiles).toContain(uploadFileErrorPath);
    expect(sourceFiles).toContain(uploadErrorFormatterPath);
  });

  it('keeps auth current-user dependency on the upload page owner and out of feature runtime', () => {
    const sourceFiles = [...collectSourceFiles(uploadMeetingRoot), ...collectSourceFiles(uploadMeetingPagesRoot)]
      .filter((filePath) => filePath !== uploadPageModelPath);

    const violations = sourceFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter(
            (line) =>
              line.includes("from '@/features/auth'") || line.includes('from "@/features/auth"'),
          )
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    const uploadPageModelSource = fs.readFileSync(uploadPageModelPath, 'utf8');
    expect(violations).toEqual([]);

    expect(uploadPageModelSource).toContain("import { useCurrentUser } from '@/features/auth';");
    expect(uploadPageModelSource).toContain('const { user } = useCurrentUser();');
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);
    expect(fs.existsSync(uploadCurrentUserAdapterPath)).toBe(false);
  });

  it('wires upload pipeline and error mapping through local upload shared boundary', () => {
    const pipelineSource = fs.readFileSync(uploadPipelinePath, 'utf8');
    const fileErrorSource = fs.readFileSync(uploadFileErrorPath, 'utf8');
    const errorFormatterSource = fs.readFileSync(uploadErrorFormatterPath, 'utf8');
    const sharedBoundarySource = fs.readFileSync(uploadSharedBoundaryPath, 'utf8');

    expect(pipelineSource).toContain("from '../shared-boundary';");
    expect(fileErrorSource).toContain("from '../shared-boundary';");
    expect(errorFormatterSource).toContain("from '../shared-boundary';");

    expect(sharedBoundarySource).toContain("import { kubbAuthRequestClient");
    expect(sharedBoundarySource).toContain("import i18n from '@/shared/config/i18n/i18n';");
    expect(sharedBoundarySource).toContain('export const requestUploadMeetingApi');
    expect(sharedBoundarySource).toContain('export const translateUploadMeetingError');
    expect(sharedBoundarySource).toContain('export const translateUploadMeetingAuthError');
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/upload-meeting/model/adapters/upload-meeting-shared.shared-adapter.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/upload-meeting/model/ports/upload-meeting-shared.port.ts')),
    ).toBe(false);
  });
});
