import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-193 ai-chat UI stack decomposition', () => {
  it('keeps AskAiWidget as a thin auth/context wrapper', () => {
    const widgetPath = path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx');
    const widgetSource = fs.readFileSync(widgetPath, 'utf8');
    const widgetLoc = widgetSource.split('\n').length;

    expect(widgetLoc).toBeLessThanOrEqual(80);
    expect(widgetSource).toContain("import { useAuthStore, useCurrentUser } from '@/features/auth';");
    expect(widgetSource).toContain("import { AskAiWidgetSession } from './AskAiWidgetSession';");
    expect(widgetSource).toContain('export interface AskAiWidgetProps {');
    expect(widgetSource).toContain('const sessionOwnerKey = [');
    expect(widgetSource).toContain('<AskAiWidgetSession');
    expect(widgetSource).not.toContain('useAskAiWidgetView({');
    expect(widgetSource).not.toContain("import { HeaderBar } from '../ChatHeader/HeaderBar';");
  });

  it('co-locates single-use props with ai-chat UI components and keeps helper delegation', () => {
    const widgetSession = readSource('src/features/ai-chat/modules/AskAiWidget/AskAiWidgetSession.tsx');
    const widget = readSource('src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx');
    const header = readSource('src/features/ai-chat/modules/ChatHeader/HeaderBar.tsx');
    const messagesPane = readSource('src/features/ai-chat/modules/ChatConversation/MessagesPane.tsx');
    const actionButtons = readSource('src/features/ai-chat/modules/ChatConversation/ActionButtons.tsx');
    const animatedAssistantText = readSource(
      'src/features/ai-chat/modules/ChatConversation/AnimatedAssistantText.tsx',
    );
    const chatInput = readSource('src/features/ai-chat/modules/ChatComposer/ChatInput.tsx');
    const threadsPane = readSource('src/features/ai-chat/modules/ChatThreads/ThreadsPane.tsx');
    const aiChatConstants = readSource('src/features/ai-chat/modules/ai-chat.constants.ts');
    const widgetView = readSource('src/features/ai-chat/modules/AskAiWidget/use-ask-ai-widget-view.ts');

    expect(widget).toContain('export interface AskAiWidgetProps {');
    expect(widgetSession).toContain('interface AskAiWidgetSessionProps {');
    expect(header).toContain('interface HeaderBarProps {');
    expect(messagesPane).toContain('interface MessagesPaneProps {');
    expect(actionButtons).toContain('interface ActionButtonsProps {');
    expect(animatedAssistantText).toContain('interface AnimatedAssistantTextProps {');
    expect(chatInput).toContain('interface ChatInputProps {');
    expect(threadsPane).toContain('interface ThreadsPaneProps {');

    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/ask-ai-widget.types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/ask-ai-widget.labels.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatHeader/chat-header.types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatConversation/chat-conversation.types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatComposer/chat-composer.types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatThreads/chat-threads.types.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatConversation/action-buttons.constants.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatConversation/messages-pane.constants.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatThreads/threads-pane.constants.ts'))).toBe(false);

    expect(widgetSession).toContain("import { HeaderBar } from '../ChatHeader/HeaderBar';");
    expect(widgetSession).toContain("import { MessagesPane } from '../ChatConversation/MessagesPane';");
    expect(widgetSession).toContain("import { ThreadsPane } from '../ChatThreads/ThreadsPane';");
    expect(widgetSession).toContain("import { ActionButtons } from '../ChatConversation/ActionButtons';");
    expect(widgetSession).toContain("import { ChatInput } from '../ChatComposer/ChatInput';");
    expect(widgetSession).toContain("import { resolveAskAiWidgetSessionLabels } from '../ai-chat.constants';");
    expect(header).toContain("useTranslation('ai-chat')");
    expect(messagesPane).toContain("useTranslation('ai-chat')");
    expect(actionButtons).toContain("useTranslation('ai-chat')");
    expect(chatInput).toContain("useTranslation('ai-chat')");
    expect(threadsPane).toContain("useTranslation('ai-chat')");
    expect(header).toContain("import { resolveAiChatHeaderLabels } from '../ai-chat.constants';");
    expect(actionButtons).toContain("import { resolveAiChatActionButtonsLabels } from '../ai-chat.constants';");
    expect(messagesPane).toContain("import { resolveAiChatMessagesPaneLabels } from '../ai-chat.constants';");
    expect(chatInput).toContain("import { resolveAiChatInputLabels } from '../ai-chat.constants';");
    expect(threadsPane).toContain("import { resolveAiChatThreadsPaneLabels } from '../ai-chat.constants';");
    expect(aiChatConstants).toContain('export const resolveAskAiWidgetSessionLabels =');
    expect(aiChatConstants).toContain('export const resolveAiChatHeaderLabels =');
    expect(aiChatConstants).toContain('export const resolveAiChatActionButtonsLabels =');
    expect(aiChatConstants).toContain('export const resolveAiChatMessagesPaneLabels =');
    expect(aiChatConstants).toContain('export const resolveAiChatInputLabels =');
    expect(aiChatConstants).toContain('export const resolveAiChatThreadsPaneLabels =');
    expect(threadsPane).toContain('formatAiChatThreadIdPreview(id)');
    expect(actionButtons).toContain('createAiChatPopoverVisibilityHandlers(setIsCopyPopoverOpen)');
    expect(actionButtons).toContain('createAiChatPopoverVisibilityHandlers(setIsNewChatPopoverOpen)');
    expect(chatInput).toContain('resolveAiChatTextareaHeight(node.scrollHeight)');
    expect(widgetView).toContain(
      "import { deriveAiChatConversationView } from '../ChatConversation/chat-conversation-view';",
    );
  });

  it('keeps mixed ui/model owner-layer removed after follow-up cleanup', () => {
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/ui/model'))).toBe(false);
    expect(fs.existsSync(path.resolve(repoRoot, 'src/features/ai-chat/ui'))).toBe(false);
  });
});
