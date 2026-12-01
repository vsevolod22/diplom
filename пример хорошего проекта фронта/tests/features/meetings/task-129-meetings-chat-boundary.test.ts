import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const meetingsCommentsRoot = path.resolve(repoRoot, 'src/features/meetings/comments');
const meetingChatHookPath = path.resolve(repoRoot, 'src/features/meetings/comments/model/hooks/use-meeting-chat.ts');
const meetingChatAuthAdapterPath = path.resolve(
  repoRoot,
  'src/features/meetings/model/adapters/meeting-chat-access-token.auth-adapter.ts',
);
const commentsSidebarPath = path.resolve(
  repoRoot,
  'src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx',
);
const commentsSidebarControllerPath = path.resolve(
  repoRoot,
  'src/features/meetings/comments/model/hooks/use-comments-sidebar-controller.ts',
);
const commentsSidebarTargetModelPath = path.resolve(
  repoRoot,
  'src/features/meetings/comments/model/modules/comments-sidebar-target.ts',
);
const commentsSidebarUiTypesPath = path.resolve(
  repoRoot,
  'src/features/meetings/comments/model/types/comments-sidebar-ui.types.ts',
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

describe('TASK-129 meetings chat boundary contracts', () => {
  it('chat api/hooks/ui avoid deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!meetings\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = [...collectSourceFiles(meetingsCommentsRoot), meetingChatHookPath];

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

  it('useMeetingChat consumes auth token via the auth public API', () => {
    const hookSource = fs.readFileSync(meetingChatHookPath, 'utf8');

    expect(hookSource).toContain("import { useAuthStore } from '@/features/auth';");
    expect(hookSource).toContain('const accessToken = useAuthStore((state) => state.access_token);');
    expect(hookSource).not.toContain("from '@/features/auth/model/store';");
    expect(fs.existsSync(meetingChatAuthAdapterPath)).toBe(false);
  });

  it('comments sidebar depends on chat quote contract instead of edit-review internals', () => {
    const source = fs.readFileSync(commentsSidebarPath, 'utf8');
    const controllerSource = fs.readFileSync(commentsSidebarControllerPath, 'utf8');
    const targetModelSource = fs.readFileSync(commentsSidebarTargetModelPath, 'utf8');
    const uiTypesSource = fs.readFileSync(commentsSidebarUiTypesPath, 'utf8');

    expect(source).toContain("from '../../model/types/comments-sidebar-ui.types';");
    expect(controllerSource).toContain('type MeetingCommentQuote,');
    expect(controllerSource).toContain("} from '../types/chat.types';");
    expect(controllerSource).toContain("from '../types/comments-sidebar-ui.types';");
    expect(controllerSource).toContain("from '../modules/comments-sidebar-target';");
    expect(uiTypesSource).toContain("import type { UseMeetingChatResult } from '../hooks/use-meeting-chat';");
    expect(uiTypesSource).toContain('pendingQuote?: MeetingCommentQuote | null;');
    expect(targetModelSource).toContain('export interface PendingCommentTarget');
    expect(source).not.toContain("from '@/features/meetings/modules/edit-review';");
    expect(source).not.toContain('SelectionQuotePayload');
  });
});
