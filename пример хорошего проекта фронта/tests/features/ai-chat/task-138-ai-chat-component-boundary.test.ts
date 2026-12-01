import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const aiChatRoot = path.resolve(repoRoot, 'src/features/ai-chat');
const askAiWidgetPath = path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx');
const sendAiMessageHookPath = path.resolve(repoRoot, 'src/features/ai-chat/model/api/use-send-ai-message.ts');
const aiChatUserContextAdapterPath = path.resolve(
  repoRoot,
  'src/features/ai-chat/model/adapters/ai-chat-user-context.auth-adapter.ts',
);
const aiChatUserContextPortPath = path.resolve(
  repoRoot,
  'src/features/ai-chat/model/ports/ai-chat-user-context.port.ts',
);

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

describe('TASK-138 ai-chat component boundary contracts', () => {
  it('ai-chat feature keeps direct auth imports constrained to owner files', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!ai-chat\b)[^'"]+\/(model|modules|ui|lib)\//;
    const allowedCrossFeatureFiles = new Set([askAiWidgetPath, sendAiMessageHookPath]);
    const files = collectSourceFiles(aiChatRoot).filter((filePath) => !allowedCrossFeatureFiles.has(filePath));

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => line.includes("from '@/features/") || line.includes('from "@/features/'))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(collectSourceFiles(aiChatRoot)).toContain(askAiWidgetPath);
  });

  it('AskAiWidget consumes auth user data through the auth public API', () => {
    const widgetSource = fs.readFileSync(askAiWidgetPath, 'utf8');

    expect(widgetSource).toContain("import { useAuthStore, useCurrentUser } from '@/features/auth';");
    expect(widgetSource).toContain('const { user } = useCurrentUser();');
    expect(widgetSource).toContain('const accessToken = useAuthStore((state) => state.access_token);');
    expect(widgetSource).toContain('const userId = user?.id ?? null;');
    expect(widgetSource).toContain('const defaultTenantId = user?.company_id ?? null;');
    expect(widgetSource).toContain('const resolvedTenantId = tenantId ?? defaultTenantId;');
    expect(widgetSource).not.toMatch(/from ['"]@\/features\/auth\/(model|modules|ui|lib)\//);

    expect(fs.existsSync(aiChatUserContextAdapterPath)).toBe(false);
    expect(fs.existsSync(aiChatUserContextPortPath)).toBe(false);
  });

  it('removes the legacy useAiChat owner file', () => {
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/useAiChat.ts'))).toBe(false);
  });
});
