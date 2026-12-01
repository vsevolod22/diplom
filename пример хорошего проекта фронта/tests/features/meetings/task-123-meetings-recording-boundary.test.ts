import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const mediaRoot = path.resolve(repoRoot, 'src/features/meetings/media');
const recorderHookPath = path.resolve(mediaRoot, 'useWebSocketRecorder.ts');
const legacyRecorderHookPath = path.resolve(
  repoRoot,
  'src/features/meetings',
  'hooks',
  'useWebSocketRecorder.ts',
);
const authAdapterPath = path.resolve(mediaRoot, 'meeting-recorder-access-token.auth-adapter.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-123 meetings recording boundary contracts', () => {
  it('media stack avoids deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!meetings\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = collectSourceFiles(mediaRoot);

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

  it('canonical websocket recorder stays in media and legacy hooks are no longer part of the contract', () => {
    const hookSource = fs.readFileSync(recorderHookPath, 'utf8');

    expect(hookSource).toContain("import { useAuthStore } from '@/features/auth';");
    expect(hookSource).toContain('const accessToken = useAuthStore.getState().access_token;');
    expect(hookSource).not.toContain("from '@/features/auth/model/store/authStore';");
    expect(fs.existsSync(legacyRecorderHookPath)).toBe(false);
    expect(fs.existsSync(authAdapterPath)).toBe(false);
  });
});
