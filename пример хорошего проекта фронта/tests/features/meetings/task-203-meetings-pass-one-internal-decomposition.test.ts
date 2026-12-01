import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

const lineCount = (source: string) => source.split('\n').length;

describe('TASK-203 meetings pass #1 decomposition contracts', () => {
  it('keeps target files under 200 LOC threshold', () => {
    const commentsSidebar = readSource('src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx');
    const createColumns = readSource('src/features/meetings/list/modules/MeetingsCard/createColumns.tsx');
    const createColumnsRegistry = readSource(
      'src/features/meetings/list/modules/MeetingsCard/createColumns.registry.tsx',
    );
    const meetingsCard = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingsCard.tsx');

    expect(lineCount(commentsSidebar)).toBeLessThanOrEqual(200);
    expect(lineCount(createColumns)).toBeLessThanOrEqual(200);
    expect(lineCount(createColumnsRegistry)).toBeLessThanOrEqual(200);
    expect(lineCount(meetingsCard)).toBeLessThanOrEqual(200);
  });

  it('keeps meetings-card decomposition while storing component props рядом с компонентами', () => {
    const meetingsCard = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingsCard.tsx');
    const createColumns = readSource('src/features/meetings/list/modules/MeetingsCard/createColumns.tsx');
    const createColumnsTypes = readSource('src/features/meetings/list/modules/MeetingsCard/createColumns.types.ts');
    const createColumnsRegistry = readSource(
      'src/features/meetings/list/modules/MeetingsCard/createColumns.registry.tsx',
    );
    const meetingActionsCell = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingActionsCell.tsx');
    const meetingParticipantsCell = readSource(
      'src/features/meetings/list/modules/MeetingsCard/MeetingParticipantsCell.tsx',
    );
    const meetingAccessesCell = readSource('src/features/meetings/list/modules/MeetingsCard/MeetingAccessesCell.tsx');
    const meetingActionDialogs = readSource(
      'src/features/meetings/list/modules/MeetingsCard/MeetingActionDialogs.tsx',
    );
    const meetingCardSkeleton = readSource(
      'src/features/meetings/list/modules/MeetingsCard/MeetingsCardSkeleton.tsx',
    );
    const mobileMeetingCard = readSource('src/features/meetings/list/modules/MeetingsCard/MobileMeetingCard.tsx');
    const mobileParticipants = readSource('src/features/meetings/list/modules/MeetingsCard/MobileParticipants.tsx');

    expect(meetingsCard).toContain("from './MeetingsCardDesktopView';");
    expect(meetingsCard).toContain("from './MeetingsCardMobileView';");
    expect(meetingsCard).not.toContain("from './MeetingsCard.types';");
    expect(meetingsCard).toContain('export interface MeetingParticipant');
    expect(meetingsCard).toContain('export interface MeetingsCardProps');
    expect(meetingsCard).toContain('export type MeetingsSortBy =');

    expect(createColumns).toContain("import { buildColumnsRegistry } from './createColumns.registry';");
    expect(createColumns).toContain("from './createColumns.types';");
    expect(createColumns).toContain("from './MeetingsCard';");

    expect(createColumnsTypes).toContain('export type ColumnKey =');
    expect(createColumnsTypes).toContain('export type ColumnsBuildOptions =');
    expect(createColumnsTypes).toContain("from './MeetingsCard';");
    expect(createColumnsRegistry).toContain("import { MeetingActionsCell } from './MeetingActionsCell';");
    expect(createColumnsRegistry).toContain("import { MeetingParticipantsCell } from './MeetingParticipantsCell';");
    expect(createColumnsRegistry).toContain("import { MeetingAccessesCell } from './MeetingAccessesCell';");
    expect(createColumnsRegistry).not.toContain('const MeetingActionsCell = (');
    expect(createColumnsRegistry).not.toContain('useMeetingCardActions({');

    expect(meetingActionsCell).toContain('useMeetingCardActions({');
    expect(meetingActionsCell).toContain('<MeetingActionDialogs');
    expect(meetingActionsCell).toContain('interface MeetingActionsCellProps');

    expect(meetingParticipantsCell).toContain('interface MeetingParticipantsCellProps');

    expect(meetingAccessesCell).toContain('interface MeetingAccessesCellProps');

    expect(meetingActionDialogs).toContain('interface MeetingActionDialogsProps');

    expect(meetingCardSkeleton).toContain('interface MeetingRowSkeletonProps');

    expect(mobileMeetingCard).toContain('interface MobileMeetingCardProps');

    expect(mobileParticipants).toContain('interface MobileParticipantsProps');
  });

  it('delegates comments sidebar controller logic to dedicated model hook', () => {
    const commentsSidebar = readSource('src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx');
    const commentsSidebarController = readSource(
      'src/features/meetings/comments/model/hooks/use-comments-sidebar-controller.ts',
    );

    expect(commentsSidebar).toContain("from '../../model/hooks/use-comments-sidebar-controller';");
    expect(commentsSidebar).toContain('<CommentsSidebarStatus');
    expect(commentsSidebar).toContain('<CommentsSidebarComposer');
    expect(commentsSidebar).not.toContain('resolvePendingCommentTarget(');
    expect(commentsSidebar).not.toContain('resolvePendingCommentHighlight(');

    expect(commentsSidebarController).toContain('resolvePendingCommentTarget({');
    expect(commentsSidebarController).toContain('resolvePendingCommentHighlight(');
    expect(commentsSidebarController).toContain('isMeetingChatConnecting(status)');
  });

  it('extracts comments sidebar props and view contracts into dedicated ui types module', () => {
    const commentsSidebar = readSource('src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx');
    const commentActions = readSource('src/features/meetings/comments/ui/CommentActions.tsx');
    const commentComposer = readSource('src/features/meetings/comments/ui/CommentComposer.tsx');
    const commentItem = readSource('src/features/meetings/comments/ui/CommentItem.tsx');
    const commentsThread = readSource('src/features/meetings/comments/ui/CommentsThread.tsx');
    const commentsSidebarComposer = readSource('src/features/meetings/comments/ui/CommentsSidebarComposer.tsx');
    const commentsSidebarController = readSource(
      'src/features/meetings/comments/model/hooks/use-comments-sidebar-controller.ts',
    );
    const quotePreview = readSource('src/features/meetings/comments/ui/QuotePreview.tsx');
    const commentsSidebarUiTypes = readSource(
      'src/features/meetings/comments/model/types/comments-sidebar-ui.types.ts',
    );

    expect(commentsSidebar).toContain("from '../../model/types/comments-sidebar-ui.types';");
    expect(commentsSidebar).not.toContain('interface CommentsSidebarProps');

    expect(commentActions).toContain("from '../model/types/comments-sidebar-ui.types';");
    expect(commentActions).not.toContain('interface CommentActionsProps');

    expect(commentComposer).toContain("from '../model/types/comments-sidebar-ui.types';");
    expect(commentComposer).not.toContain('interface CommentInputProps');

    expect(commentItem).toContain("from '../model/types/comments-sidebar-ui.types';");
    expect(commentItem).not.toContain('interface CommentItemProps');

    expect(commentsThread).toContain("from '../model/types/comments-sidebar-ui.types';");
    expect(commentsThread).not.toContain('interface CommentsThreadProps');

    expect(commentsSidebarComposer).toContain('const [commentValue, setCommentValue] = useState(\'\');');
    expect(commentsSidebarComposer).toContain('const [isSubmittingComment, setIsSubmittingComment] = useState(false);');
    expect(commentsSidebarController).not.toContain("const [commentValue, setCommentValue] = useState('');");
    expect(commentsSidebarController).not.toContain('const [isSubmittingComment, setIsSubmittingComment] = useState(false);');

    expect(quotePreview).toContain("from '../model/types/comments-sidebar-ui.types';");
    expect(quotePreview).not.toContain('interface QuotePreviewProps');

    expect(commentsSidebarUiTypes).toContain('export interface CommentsSidebarProps');
    expect(commentsSidebarUiTypes).toContain('export interface CommentActionsProps');
    expect(commentsSidebarUiTypes).toContain('export interface CommentInputProps');
    expect(commentsSidebarUiTypes).toContain('export interface CommentItemProps');
    expect(commentsSidebarUiTypes).toContain('export interface CommentsThreadProps');
    expect(commentsSidebarUiTypes).toContain('export interface QuotePreviewProps');
    expect(commentsSidebarUiTypes).toContain('export interface UseCommentsSidebarControllerParams');
  });
});
