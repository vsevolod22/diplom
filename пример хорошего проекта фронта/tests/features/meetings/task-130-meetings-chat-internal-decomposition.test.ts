import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const meetingChatHookPath = path.resolve(repoRoot, 'src/features/meetings/comments/model/hooks/use-meeting-chat.ts');
const meetingChatStateModulePath = path.resolve(
  repoRoot,
  'src/features/meetings/comments/model/modules/meeting-chat-state.ts',
);
const commentsSidebarPath = path.resolve(repoRoot, 'src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx');
const commentsSidebarControllerPath = path.resolve(
  repoRoot,
  'src/features/meetings/comments/model/hooks/use-comments-sidebar-controller.ts',
);
const commentsSidebarTargetModulePath = path.resolve(
  repoRoot,
  'src/features/meetings/comments/model/modules/comments-sidebar-target.ts',
);

describe('TASK-130 meetings chat internal decomposition', () => {
  it('useMeetingChat delegates query key and loading-state calculations to helper module', () => {
    const hookSource = fs.readFileSync(meetingChatHookPath, 'utf8');

    expect(hookSource).toContain("from '../modules/meeting-chat-state';");
    expect(hookSource).toContain('resolveMeetingChatQueryKeys');
    expect(hookSource).toContain('isMeetingChatInitialLoading');

    expect(hookSource).not.toContain('const resolvedMeetingId = meetingId ??');
    expect(hookSource).not.toContain(
      "(status === 'connecting' || status === 'reconnecting' || status === 'idle') && totalCount === 0",
    );
  });

  it('CommentsSidebar delegates target normalization/highlight resolution and chat-status checks', () => {
    const sidebarSource = fs.readFileSync(commentsSidebarPath, 'utf8');
    const sidebarControllerSource = fs.readFileSync(commentsSidebarControllerPath, 'utf8');

    expect(sidebarSource).toContain("from '../../model/types/comments-sidebar-ui.types';");
    expect(sidebarSource).toContain("from '../../model/hooks/use-comments-sidebar-controller';");
    expect(sidebarControllerSource).toContain('resolvePendingCommentTarget');
    expect(sidebarControllerSource).toContain('resolvePendingCommentHighlight');
    expect(sidebarControllerSource).toContain('isMeetingChatConnecting');

    expect(sidebarSource).not.toContain('const normalizeTargetId =');
    expect(sidebarSource).not.toContain("status === 'connecting' || status === 'reconnecting'");
  });

  it('new chat helper modules export reusable decomposition primitives', () => {
    const hookModuleSource = fs.readFileSync(meetingChatStateModulePath, 'utf8');
    const sidebarModuleSource = fs.readFileSync(commentsSidebarTargetModulePath, 'utf8');

    expect(hookModuleSource).toContain('export const resolveMeetingChatQueryKeys =');
    expect(hookModuleSource).toContain('export const isMeetingChatConnecting =');
    expect(hookModuleSource).toContain('export const isMeetingChatInitialLoading =');

    expect(sidebarModuleSource).toContain('export const normalizeCommentTargetId =');
    expect(sidebarModuleSource).toContain('export const resolvePendingCommentTarget =');
    expect(sidebarModuleSource).toContain('export const resolvePendingCommentHighlight =');
  });
});
