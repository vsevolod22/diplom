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

describe('TASK-140 ai-chat component integration contracts', () => {
  it('keeps ask-ai widget route integrations stable on meeting/project details pages', () => {
    const aiChatPublicIndex = readSource('src/features/ai-chat/index.ts');
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const projectDetailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');

    expect(aiChatPublicIndex.source).toContain(
      "export { AskAiWidget } from './modules/AskAiWidget/AskAiWidget';",
    );
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);

    expect(meetingPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(meetingPage.source).toContain("import type { MeetingCommentQuote } from '@/features/meetings';");
    expect(meetingPage.source).toContain("import { AskAiButton } from './ui/AskAiButton';");
    expect(meetingPage.source).toContain('const [isAskAiOpen, setIsAskAiOpen] = useState(false);');
    expect(meetingPage.source).toContain('!isAskAiOpen && <AskAiButton onClick={() => setIsAskAiOpen(true)} className="z-40" />');
    expect(meetingPage.source).toContain('<AskAiWidget');
    expect(meetingPage.source).toContain('open={isAskAiOpen}');
    expect(meetingPage.source).toContain('onClose={() => setIsAskAiOpen(false)}');
    expect(meetingPage.source).toContain('meetingId={meeting.id}');
    expect(meetingPage.source).toContain('projectId={meeting.projectId}');
    expect(meetingPage.source).toContain('tenantId={user?.company_id ?? null}');

    expect(projectDetailsPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(projectDetailsPage.source).toContain(
      "import { AskAiButton } from '@/pages/dashboard/meeting/view/ui/AskAiButton';",
    );
    expect(projectDetailsPage.source).toContain('const [isAskAiOpen, setIsAskAiOpen] = useState(false);');
    expect(projectDetailsPage.source).toContain(
      '!isAskAiOpen && <AskAiButton onClick={() => setIsAskAiOpen(true)} className="z-40" />',
    );
    expect(projectDetailsPage.source).toContain('<AskAiWidget');
    expect(projectDetailsPage.source).toContain('open={isAskAiOpen}');
    expect(projectDetailsPage.source).toContain('onClose={() => setIsAskAiOpen(false)}');
    expect(projectDetailsPage.source).toContain('projectId={project.id}');
    expect(projectDetailsPage.source).toContain('tenantId={user?.company_id ?? null}');
  });

  it('keeps AskAiWidget split between thin auth wrapper and session UI owner', () => {
    const widget = readSource('src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx');
    const widgetSession = readSource('src/features/ai-chat/modules/AskAiWidget/AskAiWidgetSession.tsx');
    const widgetView = readSource('src/features/ai-chat/modules/AskAiWidget/use-ask-ai-widget-view.ts');
    const header = readSource('src/features/ai-chat/modules/ChatHeader/HeaderBar.tsx');
    const actionButtons = readSource('src/features/ai-chat/modules/ChatConversation/ActionButtons.tsx');
    const messagesPane = readSource('src/features/ai-chat/modules/ChatConversation/MessagesPane.tsx');
    const chatInput = readSource('src/features/ai-chat/modules/ChatComposer/ChatInput.tsx');
    const threadsPane = readSource('src/features/ai-chat/modules/ChatThreads/ThreadsPane.tsx');
    const aiChatConstants = readSource('src/features/ai-chat/modules/ai-chat.constants.ts');
    const actionButtonHelpers = readSource(
      'src/features/ai-chat/modules/ChatConversation/action-buttons.helpers.ts',
    );
    const chatInputHelpers = readSource('src/features/ai-chat/modules/ChatComposer/chat-input.helpers.ts');
    const threadsPaneHelpers = readSource(
      'src/features/ai-chat/modules/ChatThreads/threads-pane.helpers.ts',
    );

    expect(widget.source).toContain("import { useAuthStore, useCurrentUser } from '@/features/auth';");
    expect(widget.source).toContain("import { AskAiWidgetSession } from './AskAiWidgetSession';");
    expect(widget.source).toContain('export interface AskAiWidgetProps {');
    expect(widget.source).toContain('const { user } = useCurrentUser();');
    expect(widget.source).toContain('const accessToken = useAuthStore((state) => state.access_token);');
    expect(widget.source).toContain('const userId = user?.id ?? null;');
    expect(widget.source).toContain('const defaultTenantId = user?.company_id ?? null;');
    expect(widget.source).toContain('const resolvedTenantId = tenantId ?? defaultTenantId;');
    expect(widget.source).toContain('const sessionOwnerKey = [');
    expect(widget.source).toContain('<AskAiWidgetSession');
    expect(widget.source).not.toContain("import { HeaderBar } from '../ChatHeader/HeaderBar';");
    expect(widget.source).not.toContain('const widgetView = useAskAiWidgetView({');

    expect(widgetSession.source).toContain('interface AskAiWidgetSessionProps {');
    expect(widgetSession.source).toContain("import { useAskAiWidgetView } from './use-ask-ai-widget-view';");
    expect(widgetSession.source).toContain("import { HeaderBar } from '../ChatHeader/HeaderBar';");
    expect(widgetSession.source).toContain("import { ActionButtons } from '../ChatConversation/ActionButtons';");
    expect(widgetSession.source).toContain("import { MessagesPane } from '../ChatConversation/MessagesPane';");
    expect(widgetSession.source).toContain("import { ChatInput } from '../ChatComposer/ChatInput';");
    expect(widgetSession.source).toContain("import { ThreadsPane } from '../ChatThreads/ThreadsPane';");
    expect(widgetSession.source).toContain("import { resolveAskAiWidgetSessionLabels } from '../ai-chat.constants';");
    expect(widgetSession.source).toContain('const widgetView = useAskAiWidgetView({');
    expect(widgetSession.source).toContain("const [activeTab, setActiveTab] = useState<'chat' | 'threads'>('chat');");
    expect(widgetSession.source).toContain('resolveAskAiWidgetSessionLabels(');
    expect(widgetSession.source).toContain('selectThread(id);');
    expect(widgetSession.source).toContain("setActiveTab('chat');");
    expect(widgetSession.source).toContain('resetSession();');
    expect(widgetSession.source).not.toContain('buildAskAiWidgetLabels');
    expect(widgetSession.source).not.toMatch(/from ['"]@\/features\/auth\/(model|modules|ui|lib)\//);
    expect(widgetSession.source).not.toContain('const formatThreadId = useCallback');
    expect(widgetSession.source).not.toContain('const preventPopoverAutoFocus = useCallback');

    expect(widgetView.source).toContain("import { useGetUserThreads } from '../../model/api/use-get-user-threads';");
    expect(widgetView.source).toContain(
      "import { useAiChatConversationState } from '../../model/conversation/use-ai-chat-conversation-state';",
    );
    expect(widgetView.source).toContain(
      "import { useAiChatThreadHistory } from '../../model/conversation/use-ai-chat-thread-history';",
    );
    expect(widgetView.source).toContain(
      "import { useAiChatThreadSession } from '../../model/store/zustand/use-ai-chat-thread-session';",
    );
    expect(widgetView.source).toContain(
      "import { useAiChatSend } from '../../model/transport/use-ai-chat-send';",
    );
    expect(widgetView.source).toContain(
      "from '../../model/transport/use-ai-chat-socket-runtime';",
    );
    expect(widgetView.source).toContain(
      "import { deriveAiChatConversationView } from '../ChatConversation/chat-conversation-view';",
    );
    expect(widgetView.source).toContain('syncLatest: true,');
    expect(widgetView.source).toContain('shouldHydrate: messages.length === 0,');
    expect(widgetView.source).toContain("const threadsEnabled = open && activeTab === 'threads';");
    expect(widgetView.source).toContain('enabled: threadsEnabled,');
    expect(widgetView.source).not.toContain("import { useAiChat } from '../../model/useAiChat';");

    expect(header.source).toContain('interface HeaderBarProps {');
    expect(messagesPane.source).toContain('interface MessagesPaneProps {');
    expect(actionButtons.source).toContain('interface ActionButtonsProps {');
    expect(chatInput.source).toContain('interface ChatInputProps {');
    expect(threadsPane.source).toContain('interface ThreadsPaneProps {');
    expect(header.source).toContain("useTranslation('ai-chat')");
    expect(messagesPane.source).toContain("useTranslation('ai-chat')");
    expect(actionButtons.source).toContain("useTranslation('ai-chat')");
    expect(chatInput.source).toContain("useTranslation('ai-chat')");
    expect(threadsPane.source).toContain("useTranslation('ai-chat')");
    expect(actionButtons.source).toContain(
      '() => createAiChatPopoverVisibilityHandlers(setIsCopyPopoverOpen)',
    );
    expect(actionButtons.source).toContain(
      '() => createAiChatPopoverVisibilityHandlers(setIsNewChatPopoverOpen)',
    );
    expect(header.source).toContain("import { resolveAiChatHeaderLabels } from '../ai-chat.constants';");
    expect(actionButtons.source).toContain("import { resolveAiChatActionButtonsLabels } from '../ai-chat.constants';");
    expect(actionButtons.source).toContain(
      'const { copyLabel, copiedLabel, retryLabel, newChatLabel } = resolveAiChatActionButtonsLabels(t);',
    );
    expect(messagesPane.source).toContain("import { resolveAiChatMessagesPaneLabels } from '../ai-chat.constants';");
    expect(messagesPane.source).toContain(
      'const { emptyTitle, typingLabel, connectingLabel, connectionLostLabel, reloadLabel } =',
    );
    expect(messagesPane.source).toContain('resolveAiChatMessagesPaneLabels(t);');
    expect(chatInput.source).toContain("import { resolveAiChatInputLabels } from '../ai-chat.constants';");
    expect(threadsPane.source).toContain("import { resolveAiChatThreadsPaneLabels } from '../ai-chat.constants';");
    expect(threadsPane.source).toContain(
      'const { titleLabel, loadingLabel, emptyLabel, formatThreadLabel } = resolveAiChatThreadsPaneLabels(t);',
    );
    expect(actionButtons.source).toContain('onOpenAutoFocus={preventAiChatPopoverAutoFocus}');
    expect(actionButtons.source).toContain('onCloseAutoFocus={preventAiChatPopoverAutoFocus}');
    expect(chatInput.source).toContain('resolveAiChatTextareaHeight(node.scrollHeight)');
    expect(threadsPane.source).toContain('formatAiChatThreadIdPreview(id)');
    expect(aiChatConstants.source).toContain('export const resolveAskAiWidgetSessionLabels =');
    expect(aiChatConstants.source).toContain('export const resolveAiChatHeaderLabels =');
    expect(aiChatConstants.source).toContain('export const resolveAiChatActionButtonsLabels =');
    expect(aiChatConstants.source).toContain('export const resolveAiChatMessagesPaneLabels =');
    expect(aiChatConstants.source).toContain('export const resolveAiChatInputLabels =');
    expect(aiChatConstants.source).toContain('export const resolveAiChatThreadsPaneLabels =');

    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/ask-ai-widget.types.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatHeader/chat-header.types.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatConversation/chat-conversation.types.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatComposer/chat-composer.types.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatThreads/chat-threads.types.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/ask-ai-widget.labels.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatConversation/action-buttons.constants.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatConversation/messages-pane.constants.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatThreads/threads-pane.constants.ts')),
    ).toBe(false);

    expect(actionButtonHelpers.source).toContain('export const createAiChatPopoverVisibilityHandlers =');
    expect(actionButtonHelpers.source).toContain('export const preventAiChatPopoverAutoFocus =');
    expect(chatInputHelpers.source).toContain('export const resolveAiChatTextareaHeight =');
    expect(threadsPaneHelpers.source).toContain('export const formatAiChatThreadIdPreview =');
  });

  it('keeps lifecycle ownership split across bounded modules and read wrappers thin', () => {
    const widgetView = readSource('src/features/ai-chat/modules/AskAiWidget/use-ask-ai-widget-view.ts');
    const history = readSource('src/features/ai-chat/model/conversation/use-ai-chat-thread-history.ts');
    const send = readSource('src/features/ai-chat/model/transport/use-ai-chat-send.ts');
    const sendHook = readSource('src/features/ai-chat/model/api/use-send-ai-message.ts');
    const threadSession = readSource(
      'src/features/ai-chat/model/store/zustand/use-ai-chat-thread-session.ts',
    );
    const socketRuntime = readSource('src/features/ai-chat/model/transport/use-ai-chat-socket-runtime.ts');
    const transportControl = readSource(
      'src/features/ai-chat/model/transport/use-ai-chat-transport-control.ts',
    );
    const incomingHandler = readSource(
      'src/features/ai-chat/model/transport/handle-ai-chat-incoming-message.ts',
    );
    const userThreads = readSource('src/features/ai-chat/model/api/use-get-user-threads.ts');
    const latestThread = readSource('src/features/ai-chat/model/api/use-get-latest-thread.ts');
    const threadMessages = readSource('src/features/ai-chat/model/api/use-get-thread-messages.ts');
    const threadBoundary = readSource('src/features/ai-chat/model/api/thread-query-boundary.ts');

    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/useAiChat.ts')),
    ).toBe(false);
    expect(widgetView.source).toContain(
      'const { setDisconnectHandler, disconnectTransportSession } = useAiChatTransportControl();',
    );
    expect(widgetView.source).toContain(
      'const { messages, status, error, conversation } = useAiChatConversationState();',
    );
    expect(widgetView.source).toContain('useAiChatThreadHistory({');
    expect(widgetView.source).toContain('const session = useMemo(');
    expect(widgetView.source).toContain('const { connectTransportSession } = useAiChatTransport({');
    expect(widgetView.source).toContain('const { isSending, send, retryLast } = useAiChatSend({');

    expect(history.source).toContain('shouldHydrate,');
    expect(history.source).toContain('if (!enabled || !threadId || !shouldHydrate || !threadData?.messages) {');
    expect(history.source).toContain('threadData.messages.map(mapThreadMessageToUiMessage).filter(isDefinedUiMessage),');

    expect(send.source).toContain('const hasContext = Boolean(meetingId || projectId);');
    expect(send.source).toContain('resolveAiChatResponseThreadTargets({');
    expect(send.source).toContain('socket.subscribe(assistantId);');
    expect(send.source).toContain('resolveAiChatSendErrorMessage(err) ??');
    expect(send.source).toContain('conversation.reportSendFailure(failMsg);');

    expect(sendHook.source).toContain('useRootRouterCreateMessagesApiV1Messages(');
    expect(sendHook.source).toContain('return mutation.mutateAsync({ data: normalizedBody }).then((response) => response.data);');
    expect(sendHook.source).toContain('delete normalizedBody.thread_id;');
    expect(sendHook.source).toContain('export const resolveAiChatSendErrorMessage =');
    expect(sendHook.source).toContain('formatApiErrorMessage(parsedError.detail)');

    expect(threadSession.source).toContain('enabled: enabled && syncLatest,');
    expect(threadSession.source).toContain('flowStoreRef.current = createAiChatFlowStore(null);');

    expect(transportControl.source).toContain(
      'export const useAiChatTransportControl = (): UseAiChatTransportControlResult => {',
    );
    expect(socketRuntime.source).toContain('export const useAiChatTransport = ({');
    expect(socketRuntime.source).toContain('setDisconnectHandler(() => {');
    expect(socketRuntime.source).toContain('const { client, open, close } = useWebSocket(resolveSocketUrl, {');
    expect(incomingHandler.source).toContain('resolveIncomingDoneThreadTransition({');
    expect(incomingHandler.source).toContain('incoming.data.error_message.trim() ||');
    expect(incomingHandler.source).toContain("i18n.t('ai-chat:errors.stream_failed'");
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/chat-transport-session.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/transport/use-ai-chat-transport.ts')),
    ).toBe(false);

    expect(userThreads.source).toContain("useRootGetThreadIdsByUserApiV1ThreadsByUserUserId");
    expect(userThreads.source).toContain('select: selectAiChatThreadsResponseData,');
    expect(userThreads.source).not.toContain('.queryFn');
    expect(latestThread.source).toContain('useRootGetLatestThreadIdByUserApiV1ThreadsByUserUserIdLatest');
    expect(latestThread.source).toContain('select: selectAiChatLatestThreadResponseData,');
    expect(latestThread.source).not.toContain('.queryFn');
    expect(threadMessages.source).toContain('useRootGetThreadHistoryApiV1ThreadsThreadId');
    expect(threadMessages.source).toContain('select: selectAiChatThreadMessagesResponseData,');
    expect(threadMessages.source).toContain('refetchOnWindowFocus: false,');
    expect(threadMessages.source).not.toContain('.queryFn');
    expect(threadBoundary.source).toContain('export const selectAiChatThreadsResponseData =');
    expect(threadBoundary.source).toContain('export const selectAiChatLatestThreadResponseData =');
  });
});
