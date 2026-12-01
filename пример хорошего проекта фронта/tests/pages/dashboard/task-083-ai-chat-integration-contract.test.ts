import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-083 ai-chat integration contracts on key pages', () => {
  it('meeting page keeps ask-ai button/widget wiring with meeting/project context', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');

    expect(meetingPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(meetingPage.source).toContain("import type { MeetingCommentQuote } from '@/features/meetings';");
    expect(meetingPage.source).toContain("import { AskAiButton } from './ui/AskAiButton';");
    expect(meetingPage.source).toContain('const [isAskAiOpen, setIsAskAiOpen] = useState(false);');
    expect(meetingPage.source).toContain('!isAskAiOpen && <AskAiButton onClick={() => setIsAskAiOpen(true)} className="z-40" />');
    expect(meetingPage.source).toContain('<AskAiWidget');
    expect(meetingPage.source).toContain('onClose={() => setIsAskAiOpen(false)}');
    expect(meetingPage.source).toContain('meetingId={meeting.id}');
    expect(meetingPage.source).toContain('projectId={meeting.projectId}');
    expect(meetingPage.source).toContain('tenantId={user?.company_id ?? null}');
  });

  it('project details page keeps ask-ai integration with project and tenant context', () => {
    const projectDetailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');

    expect(projectDetailsPage.source).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(projectDetailsPage.source).toContain(
      "import { AskAiButton } from '@/pages/dashboard/meeting/view/ui/AskAiButton';",
    );
    expect(projectDetailsPage.source).toContain('const [isAskAiOpen, setIsAskAiOpen] = useState(false);');
    expect(projectDetailsPage.source).toContain(
      '!isAskAiOpen && <AskAiButton onClick={() => setIsAskAiOpen(true)} className="z-40" />',
    );
    expect(projectDetailsPage.source).toContain('<AskAiWidget');
    expect(projectDetailsPage.source).toContain('onClose={() => setIsAskAiOpen(false)}');
    expect(projectDetailsPage.source).toContain('projectId={project.id}');
    expect(projectDetailsPage.source).toContain('tenantId={user?.company_id ?? null}');
  });

  it('ask-ai widget keeps auth/context resolution separate from session UI orchestration', () => {
    const widget = readSource('src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx');
    const widgetSession = readSource('src/features/ai-chat/modules/AskAiWidget/AskAiWidgetSession.tsx');
    const widgetView = readSource('src/features/ai-chat/modules/AskAiWidget/use-ask-ai-widget-view.ts');

    expect(widget.source).toContain("import { useAuthStore, useCurrentUser } from '@/features/auth';");
    expect(widget.source).toContain("import { AskAiWidgetSession } from './AskAiWidgetSession';");
    expect(widget.source).toContain('export interface AskAiWidgetProps {');
    expect(widget.source).toContain('const sessionOwnerKey = [');
    expect(widget.source).toContain('<AskAiWidgetSession');
    expect(widget.source).not.toContain('const widgetView = useAskAiWidgetView({');

    expect(widgetSession.source).toContain("import { useAskAiWidgetView } from './use-ask-ai-widget-view';");
    expect(widgetSession.source).toContain("import { HeaderBar } from '../ChatHeader/HeaderBar';");
    expect(widgetSession.source).toContain("import { ActionButtons } from '../ChatConversation/ActionButtons';");
    expect(widgetSession.source).toContain("import { MessagesPane } from '../ChatConversation/MessagesPane';");
    expect(widgetSession.source).toContain("import { ChatInput } from '../ChatComposer/ChatInput';");
    expect(widgetSession.source).toContain("import { ThreadsPane } from '../ChatThreads/ThreadsPane';");
    expect(widgetSession.source).toContain("import { resolveAskAiWidgetSessionLabels } from '../ai-chat.constants';");
    expect(widgetSession.source).toContain('const widgetView = useAskAiWidgetView({');
    expect(widgetSession.source).toContain('resolveAskAiWidgetSessionLabels(');
    expect(widgetSession.source).not.toContain('buildAskAiWidgetLabels');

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
    expect(widgetView.source).toContain('shouldHydrate: messages.length === 0,');
    expect(widgetView.source).toContain("const threadsEnabled = open && activeTab === 'threads';");
    expect(widgetView.source).not.toContain("import { useAiChat } from '../../model/useAiChat';");
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/ask-ai-widget.labels.ts')),
    ).toBe(false);
  });

  it('ai-chat model/api/ws stack keeps transport and boundary invariants', () => {
    const history = readSource('src/features/ai-chat/model/conversation/use-ai-chat-thread-history.ts');
    const send = readSource('src/features/ai-chat/model/transport/use-ai-chat-send.ts');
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
    const sendHook = readSource('src/features/ai-chat/model/api/use-send-ai-message.ts');

    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/useAiChat.ts')),
    ).toBe(false);
    expect(threadSession.source).toContain('enabled: enabled && syncLatest,');
    expect(threadSession.source).toContain('flowStoreRef.current = createAiChatFlowStore(null);');

    expect(history.source).toContain('shouldHydrate,');
    expect(history.source).toContain('if (!enabled || !threadId || !shouldHydrate || !threadData?.messages) {');

    expect(send.source).toContain('resolveAiChatResponseThreadTargets({');
    expect(send.source).toContain('resolveAiChatSendErrorMessage(err) ??');
    expect(send.source).toContain('conversation.reportSendFailure(failMsg);');

    expect(transportControl.source).toContain(
      'export const useAiChatTransportControl = (): UseAiChatTransportControlResult => {',
    );
    expect(socketRuntime.source).toContain('export const useAiChatTransport = ({');
    expect(socketRuntime.source).toContain('const { connectTransportSession, disconnectTransport } = useAiChatSocketRuntime({');
    expect(socketRuntime.source).toContain('setDisconnectHandler(() => {');
    expect(socketRuntime.source).toContain('const { client, open, close } = useWebSocket(resolveSocketUrl, {');
    expect(socketRuntime.source).toContain('conversation.reportSocketError({');
    expect(socketRuntime.source).toContain('const MAX_RECONNECT_ATTEMPTS = 5;');
    expect(incomingHandler.source).toContain('resolveIncomingDoneThreadTransition({');
    expect(incomingHandler.source).toContain('incoming.data.error_message.trim() ||');

    expect(sendHook.source).toContain('useRootRouterCreateMessagesApiV1Messages(');
    expect(sendHook.source).toContain('return mutation.mutateAsync({ data: normalizedBody }).then((response) => response.data);');
    expect(sendHook.source).toContain('delete normalizedBody.thread_id;');
    expect(sendHook.source).toContain('export const resolveAiChatSendErrorMessage =');
    expect(sendHook.source).toContain('formatApiErrorMessage(parsedError.detail)');

    expect(socketRuntime.source).toContain("const AI_CHAT_WS_PATH = '/ws/chat';");
    expect(socketRuntime.source).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(socketRuntime.source).toContain('const resolveAiChatWsBaseUrl =');
    expect(socketRuntime.source).toContain('return buildWsUrl({');
    expect(socketRuntime.source).toContain('baseUrl: resolveAiChatWsBaseUrl(explicitBase),');
    expect(socketRuntime.source).toContain('allowWindowLocationFallback: true,');
    expect(socketRuntime.source).toContain('path: `${AI_CHAT_WS_PATH}/${encodedThreadId}`,');
    expect(socketRuntime.source).toContain('accessToken: accessToken ?? undefined,');
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/ai-chat-websocket.service.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/transport/use-ai-chat-transport.ts')),
    ).toBe(false);
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/model/transport/use-ai-chat-ws-url.ts')),
    ).toBe(false);
  });
});
