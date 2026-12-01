import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-131 meetings chat integration contracts', () => {
  it('keeps meeting page quote bridge and comments sidebar wiring stable', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const meetingCommentsArea = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingCommentsArea.tsx',
    );
    const meetingReviewSection = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingReviewSection.tsx',
    );
    const meetingInsightsTabs = readSource(
      'src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx',
    );

    expect(meetingPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(meetingPage.source).toContain("import type { MeetingCommentQuote } from '@/features/meetings';");
    expect(meetingPage.source).toContain(
      "import { MeetingCommentsArea } from './modules/MeetingCommentsArea';",
    );
    expect(meetingCommentsArea.source).toContain(
      "import { type MeetingCommentQuote, useMeetingChat } from '@/features/meetings';",
    );
    expect(meetingCommentsArea.source).toContain("import { CommentsSidebar } from '@/features/meetings';");
    expect(meetingPage.source).toContain(
      'const [pendingQuote, setPendingQuote] = useState<SelectionQuotePayload | null>(null);',
    );
    expect(meetingPage.source).toContain(
      'const [highlightedQuote, setHighlightedQuote] = useState<MeetingCommentQuote | null>(null);',
    );
    expect(meetingPage.source).toContain(
      'const [quoteNavigationToken, setQuoteNavigationToken] = useState(0);',
    );
    expect(meetingPage.source).toContain(
      'const [preserveHighlightOnClose, setPreserveHighlightOnClose] = useState(false);',
    );
    expect(meetingPage.source).toContain(
      'const handleQuoteToChat = useCallback((quote: SelectionQuotePayload) => {',
    );
    expect(meetingPage.source).toContain('setPendingQuote(quote);');
    expect(meetingPage.source).toContain('setIsSidebarOpen(true);');
    expect(meetingPage.source).toContain(
      'const handleQuoteNavigate = useCallback((quote: MeetingCommentQuote) => {',
    );
    expect(meetingPage.source).toContain('setHighlightedQuote(quote);');
    expect(meetingPage.source).toContain('setQuoteNavigationToken((prev) => prev + 1);');
    expect(meetingPage.source).toContain('setPreserveHighlightOnClose(true);');
    expect(meetingPage.source).toContain('setIsSidebarOpen(false);');
    expect(meetingReviewSection.source).toContain('<MeetingInsightsTabs');
    expect(meetingReviewSection.source).toContain('onQuoteToChat={onQuoteToChat}');
    expect(meetingReviewSection.source).toContain('highlightedQuote={highlightedQuote}');
    expect(meetingReviewSection.source).toContain('quoteNavigationToken={quoteNavigationToken}');
    expect(meetingReviewSection.source).toContain('onClearHighlight={onClearHighlight}');
    expect(meetingCommentsArea.source).toContain('<CommentsSidebar');
    expect(meetingCommentsArea.source).toContain('chat={meetingChat}');
    expect(meetingCommentsArea.source).toContain('pendingQuote={pendingQuote}');
    expect(meetingCommentsArea.source).toContain('onPendingQuoteClear={onPendingQuoteClear}');
    expect(meetingCommentsArea.source).toContain('onRequestHighlight={onRequestHighlight}');
    expect(meetingCommentsArea.source).toContain('onQuoteNavigate={onQuoteNavigate}');

    expect(meetingInsightsTabs.source).toContain('<EditReviewTabs');
    expect(meetingInsightsTabs.source).toContain('onQuoteToChat={onQuoteToChat}');
    expect(meetingInsightsTabs.source).toContain('highlightedQuote={highlightedQuote}');
    expect(meetingInsightsTabs.source).toContain('quoteNavigationToken={quoteNavigationToken}');
    expect(meetingInsightsTabs.source).toContain('onClearHighlight={onClearHighlight}');
  });

  it('keeps deep-link comment target routing and sidebar target-resolution flow stable', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const commentsSidebar = readSource('src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx');
    const commentsSidebarController = readSource(
      'src/features/meetings/comments/model/hooks/use-comments-sidebar-controller.ts',
    );
    const sidebarTarget = readSource(
      'src/features/meetings/comments/model/modules/comments-sidebar-target.ts',
    );
    const sidebarUiTypes = readSource(
      'src/features/meetings/comments/model/types/comments-sidebar-ui.types.ts',
    );

    expect(meetingPage.source).toContain('const queryTargetCommentId = getSearchParamValue(searchParams, [');
    expect(meetingPage.source).toContain("'targetCommentId',");
    expect(meetingPage.source).toContain("'target_comment_id',");
    expect(meetingPage.source).toContain('const queryTargetReplyToId = getSearchParamValue(searchParams, [');
    expect(meetingPage.source).toContain("'targetReplyToId',");
    expect(meetingPage.source).toContain("'target_reply_to_id',");
    expect(meetingPage.source).toContain('setSidebarNavigationTarget((current) => ({');
    expect(meetingPage.source).toContain('requestId: (current?.requestId ?? 0) + 1');
    expect(meetingPage.source).toContain('setIsSidebarOpen(true);');
    expect(meetingPage.source).toContain(
      'navigationTargetCommentId={sidebarNavigationTarget?.targetCommentId ?? null}',
    );
    expect(meetingPage.source).toContain(
      'navigationTargetReplyToId={sidebarNavigationTarget?.targetReplyToId ?? null}',
    );
    expect(meetingPage.source).toContain(
      'navigationTargetRequestId={sidebarNavigationTarget?.requestId ?? null}',
    );

    expect(commentsSidebar.source).toContain("from '../../model/types/comments-sidebar-ui.types';");
    expect(commentsSidebar.source).toContain("from '../../model/hooks/use-comments-sidebar-controller';");
    expect(commentsSidebarController.source).toContain(
      'if (!open || targetRequestId === null || targetRequestId === undefined) {',
    );
    expect(commentsSidebarController.source).toContain(
      'if (processedTargetRequestRef.current === targetRequestId) {',
    );
    expect(commentsSidebarController.source).toContain('const pendingTarget = resolvePendingCommentTarget({');
    expect(commentsSidebarController.source).toContain(
      'const highlightedTargetId = resolvePendingCommentHighlight(',
    );
    expect(commentsSidebarController.source).toContain(
      "highlightedElement?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });",
    );
    expect(commentsSidebarController.source).toContain('pendingTargetRef.current = null;');

    expect(sidebarUiTypes.source).toContain('export interface CommentsSidebarProps');
    expect(sidebarUiTypes.source).toContain('export interface UseCommentsSidebarControllerParams');
    expect(sidebarTarget.source).toContain('export const normalizeCommentTargetId =');
    expect(sidebarTarget.source).toContain('export const resolvePendingCommentTarget =');
    expect(sidebarTarget.source).toContain('export const resolvePendingCommentHighlight =');
  });

  it('keeps chat hook, adapter, and websocket integration contracts stable', () => {
    const chatHook = readSource('src/features/meetings/comments/model/hooks/use-meeting-chat.ts');
    const chatSocketHook = readSource(
      'src/features/meetings/comments/model/hooks/use-meeting-chat-socket.ts',
    );
    const chatAdapter = readSource('src/features/meetings/comments/model/api/chat-query-adapter.ts');
    const chatSocket = readSource('src/features/meetings/comments/model/api/chat-websocket.service.ts');

    expect(chatHook.source).toContain("import { useAuthStore } from '@/features/auth';");
    expect(chatHook.source).toContain("import { useMeetingChatSocket } from './use-meeting-chat-socket';");
    expect(chatHook.source).toContain("from '../modules/meeting-chat-state';");
    expect(chatHook.source).toContain('const accessToken = useAuthStore((state) => state.access_token);');
    expect(chatHook.source).toContain(
      'const { queryKey, activeQueryKey } = useMemo(() => resolveMeetingChatQueryKeys(meetingId), [meetingId]);',
    );
    expect(chatHook.source).toContain('const { status, sendAction, requestTree, disconnect } = useMeetingChatSocket({');
    expect(chatHook.source).toContain('createMeetingChatEventHandler({');
    expect(chatHook.source).toContain('createAddCommentCommand({');
    expect(chatHook.source).toContain('createEditCommentCommand({');
    expect(chatHook.source).toContain('createDeleteCommentCommand({');
    expect(chatHook.source).toContain('adapterRef.current?.requestTree();');
    expect(chatHook.source).toContain(
      'const isInitialLoading = isMeetingChatInitialLoading(status, totalCount);',
    );

    expect(chatSocketHook.source).toContain("import { useEvent, useWebSocket } from '@/shared/hooks';");
    expect(chatSocketHook.source).toContain('const { client, open, close } = useWebSocket(resolveSocketUrl, {');
    expect(chatSocketHook.source).toContain('retry: CHAT_MAX_RECONNECT_ATTEMPTS,');
    expect(chatSocketHook.source).toContain('onConnected: handleConnected,');
    expect(chatSocketHook.source).toContain('onRetry: handleRetry,');

    expect(chatAdapter.source).toContain('const queryKey = MEETING_CHAT_QUERY_KEY(meetingId);');
    expect(chatAdapter.source).toContain('queryClient.setQueryData<MeetingCommentTree>(queryKey, mapped);');
    expect(chatAdapter.source).toContain('export const createMeetingChatEventHandler = ({');
    expect(chatAdapter.source).not.toContain('MeetingChatSocket');
    expect(chatAdapter.source).not.toContain('attachMeetingChatAdapter');

    expect(chatSocket.source).toContain("import { buildWsUrl } from '@/shared/api/ws/build-ws-url';");
    expect(chatSocket.source).toContain(
      "import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';",
    );
    expect(chatSocket.source).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(chatSocket.source).toContain('path: `${CHAT_WS_PATH}/${encodedMeetingId}/chat/`,');
    expect(chatSocket.source).not.toContain('export class MeetingChatSocket');
    expect(chatSocket.source).not.toMatch(/wss?:\/\/[^'"]+/);

    expect(
      fs.existsSync(
        path.resolve(
          repoRoot,
          'src/features/meetings/model/adapters/meeting-chat-access-token.auth-adapter.ts',
        ),
      ),
    ).toBe(false);
  });

  it('preserves TASK-129 and TASK-130 boundary/decomposition contracts in meetings chat modules', () => {
    const chatHook = readSource('src/features/meetings/comments/model/hooks/use-meeting-chat.ts');
    const commentsSidebar = readSource('src/features/meetings/comments/modules/CommentsSidebar/CommentsSidebar.tsx');
    const commentsSidebarController = readSource(
      'src/features/meetings/comments/model/hooks/use-comments-sidebar-controller.ts',
    );
    const chatStateModule = readSource(
      'src/features/meetings/comments/model/modules/meeting-chat-state.ts',
    );
    const sidebarTargetModule = readSource(
      'src/features/meetings/comments/model/modules/comments-sidebar-target.ts',
    );

    expect(chatHook.source).not.toContain("from '@/features/auth/model/store';");
    expect(chatHook.source).not.toMatch(/from ['"]@\/features\/auth\/(model|modules|ui|lib)\//);

    expect(commentsSidebarController.source).toContain('type MeetingCommentQuote,');
    expect(commentsSidebarController.source).toContain("} from '../types/chat.types';");
    expect(commentsSidebarController.source).toContain("from '../types/comments-sidebar-ui.types';");
    expect(commentsSidebar.source).toContain("from '../../model/hooks/use-comments-sidebar-controller';");
    expect(commentsSidebar.source).toContain("from '../../model/types/comments-sidebar-ui.types';");
    expect(commentsSidebar.source).not.toContain("from '@/features/meetings/modules/edit-review';");
    expect(commentsSidebar.source).not.toContain('SelectionQuotePayload');

    expect(chatStateModule.source).toContain('export const resolveMeetingChatQueryKeys =');
    expect(chatStateModule.source).toContain('export const isMeetingChatConnecting =');
    expect(chatStateModule.source).toContain('export const isMeetingChatInitialLoading =');

    expect(sidebarTargetModule.source).toContain('export const normalizeCommentTargetId =');
    expect(sidebarTargetModule.source).toContain('export const resolvePendingCommentTarget =');
    expect(sidebarTargetModule.source).toContain('export const resolvePendingCommentHighlight =');
  });
});
