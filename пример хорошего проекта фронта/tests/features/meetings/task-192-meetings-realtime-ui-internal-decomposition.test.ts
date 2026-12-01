import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) => fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-192 meetings realtime UI stack internal decomposition', () => {
  it('moves comments sidebar props and thread traversal concerns into reusable modules', () => {
    const commentsSidebar = readSource('src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx');
    const commentsSidebarController = readSource(
      'src/features/meetings/comments/model/hooks/use-comments-sidebar-controller.ts',
    );
    const commentsThread = readSource('src/features/meetings/comments/ui/CommentsThread.tsx');
    const commentsSidebarTarget = readSource(
      'src/features/meetings/comments/model/modules/comments-sidebar-target.ts',
    );
    const commentsSidebarUiTypes = readSource(
      'src/features/meetings/comments/model/types/comments-sidebar-ui.types.ts',
    );
    const commentThreadService = readSource('src/features/meetings/comments/model/services/comment-thread.ts');

    expect(commentsSidebar).toContain("from '../../model/types/comments-sidebar-ui.types';");
    expect(commentsSidebar).toContain('CommentsSidebarProps');
    expect(commentsSidebar).toContain("from '../../model/hooks/use-comments-sidebar-controller';");
    expect(commentsSidebarController).toContain("from '../types/comments-sidebar-ui.types';");
    expect(commentsSidebarController).toContain("from '../modules/comments-sidebar-target';");
    expect(commentsSidebarController).toContain('type CommentsSidebarConfirmState');
    expect(commentsSidebar).not.toContain('interface CommentsSidebarProps');
    expect(commentsThread).toContain("from '../model/types/comments-sidebar-ui.types';");
    expect(commentsThread).not.toContain('interface CommentsThreadProps');

    expect(commentsThread).toContain("from '../model/services/comment-thread';");
    expect(commentsThread).toContain('flattenMeetingCommentThreads(comments)');
    expect(commentsThread).not.toContain('const traverse =');

    expect(commentsSidebarUiTypes).toContain('export interface CommentsSidebarProps');
    expect(commentsSidebarUiTypes).toContain('export interface CommentsThreadProps');
    expect(commentsSidebarUiTypes).toContain('export interface CommentsSidebarConfirmState');
    expect(commentsSidebarUiTypes).toContain('export interface UseCommentsSidebarControllerParams');
    expect(commentsSidebarTarget).toContain('export interface PendingCommentTarget');
    expect(commentsSidebarTarget).not.toContain('export interface CommentsSidebarProps');

    expect(commentThreadService).toContain('export const flattenMeetingCommentThread =');
    expect(commentThreadService).toContain('export const flattenMeetingCommentThreads =');
  });

  it('держит recording props рядом с модальным компонентом старта записи', () => {
    const meetingRecorder = readSource('src/features/meetings/media/modules/MeetingRecorder/MeetingRecorder.tsx');
    const screenRecorder = readSource('src/features/meetings/media/modules/ScreenRecorder/ScreenRecorder.tsx');
    const startRecordingModal = readSource(
      'src/features/meetings/media/modules/StartRecordingModal/StartRecordingModal.tsx',
    );

    expect(meetingRecorder).toContain("from '../StartRecordingModal/StartRecordingModal';");

    expect(screenRecorder).toContain("from '../StartRecordingModal/StartRecordingModal';");
    expect(screenRecorder).toContain('logRecorderStreamTracks(streamForBackend);');
    expect(screenRecorder).toContain('reportRecorderAudioTracks(streamForBackend);');

    expect(startRecordingModal).toContain('export interface ScreenRecorderProps');
    expect(startRecordingModal).toContain('export interface MeetingRecorderProps');
    expect(startRecordingModal).toContain('export type ScreenRecorderStartFn =');
  });
});
