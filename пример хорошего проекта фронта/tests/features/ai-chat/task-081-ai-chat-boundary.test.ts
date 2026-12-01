import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const aiChatRoot = path.resolve(repoRoot, 'src/features/ai-chat');
const askAiWidgetPath = path.resolve(aiChatRoot, 'modules/AskAiWidget/AskAiWidget.tsx');
const sendMessageHookPath = path.resolve(aiChatRoot, 'model/api/use-send-ai-message.ts');
const authBoundaryPath = path.resolve(aiChatRoot, 'model/auth-boundary.ts');
const aiChatStorePath = path.resolve(aiChatRoot, 'model/store/zustand/store.ts');
const aiChatThreadSessionPath = path.resolve(
  aiChatRoot,
  'model/store/zustand/use-ai-chat-thread-session.ts',
);

const collectAiChatSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectAiChatSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx'))) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-081 ai-chat boundary contracts', () => {
  it('ai-chat feature has no deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!ai-chat\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = collectAiChatSourceFiles(aiChatRoot);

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

  it('ai-chat owner files use auth public API without a local ai-chat auth adapter', () => {
    const askAiWidgetSource = fs.readFileSync(askAiWidgetPath, 'utf8');
    const sendMessageHookSource = fs.readFileSync(sendMessageHookPath, 'utf8');

    expect(fs.existsSync(authBoundaryPath)).toBe(false);
    expect(fs.existsSync(path.resolve(aiChatRoot, 'model/useAiChat.ts'))).toBe(false);
    expect(askAiWidgetSource).toContain("import { useAuthStore, useCurrentUser } from '@/features/auth';");
    expect(sendMessageHookSource).toContain(
      "import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';",
    );
    expect(askAiWidgetSource).not.toContain("from '@/features/auth/model/store/authStore'");
    expect(sendMessageHookSource).not.toContain("from '@/features/auth/model/api/utils/format-error'");
  });

  it('ai-chat keeps Zustand scoped to flow owners and avoids RHF/Zod form layers', () => {
    const files = collectAiChatSourceFiles(aiChatRoot);
    const forbiddenFormPattern =
      /from ['"](react-hook-form|@hookform\/[^'"]+|zod)['"]|require\(['"](react-hook-form|@hookform\/[^'"]+|zod)['"]\)/;
    const zustandPattern = /from ['"]zustand(?:\/vanilla)?['"]|require\(['"]zustand(?:\/vanilla)?['"]\)/;
    const allowedZustandFiles = new Set([aiChatStorePath, aiChatThreadSessionPath]);

    const formViolations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenFormPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    const zustandViolations = files
      .filter((filePath) => !allowedZustandFiles.has(filePath))
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => zustandPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(formViolations).toEqual([]);
    expect(zustandViolations).toEqual([]);
  });
});
