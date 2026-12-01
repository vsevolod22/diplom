import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const askAiWidgetPath = path.resolve(repoRoot, 'src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx');
const actionButtonHelpersPath = path.resolve(
  repoRoot,
  'src/features/ai-chat/modules/ChatConversation/action-buttons.helpers.ts',
);
const chatInputHelpersPath = path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatComposer/chat-input.helpers.ts');
const threadsPaneHelpersPath = path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatThreads/threads-pane.helpers.ts');
const threadsPanePath = path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatThreads/ThreadsPane.tsx');
const actionButtonsPath = path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatConversation/ActionButtons.tsx');
const chatInputPath = path.resolve(repoRoot, 'src/features/ai-chat/modules/ChatComposer/ChatInput.tsx');

describe('TASK-139 ai-chat component internal decomposition', () => {
  const askAiWidgetSource = fs.readFileSync(askAiWidgetPath, 'utf8');
  const actionButtonHelpersSource = fs.readFileSync(actionButtonHelpersPath, 'utf8');
  const chatInputHelpersSource = fs.readFileSync(chatInputHelpersPath, 'utf8');
  const threadsPaneHelpersSource = fs.readFileSync(threadsPaneHelpersPath, 'utf8');
  const threadsPaneSource = fs.readFileSync(threadsPanePath, 'utf8');
  const actionButtonsSource = fs.readFileSync(actionButtonsPath, 'utf8');
  const chatInputSource = fs.readFileSync(chatInputPath, 'utf8');

  it('extracts reusable chat helpers into explicit feature module owners', () => {
    expect(threadsPaneHelpersSource).toContain('export const formatAiChatThreadIdPreview');
    expect(chatInputHelpersSource).toContain('export const resolveAiChatTextareaHeight');
    expect(actionButtonHelpersSource).toContain('export const createAiChatPopoverVisibilityHandlers');
    expect(actionButtonHelpersSource).toContain('export const preventAiChatPopoverAutoFocus');
  });

  it('keeps helper delegation after AskAiWidget split into dedicated chat modules', () => {
    expect(askAiWidgetSource).toContain("from '../ChatThreads/ThreadsPane';");
    expect(askAiWidgetSource).toContain("from '../ChatConversation/ActionButtons';");
    expect(askAiWidgetSource).toContain("from '../ChatComposer/ChatInput';");

    expect(threadsPaneSource).toContain('formatAiChatThreadIdPreview(id)');
    expect(chatInputSource).toContain('resolveAiChatTextareaHeight(node.scrollHeight)');
    expect(actionButtonsSource).toContain(
      'createAiChatPopoverVisibilityHandlers(setIsCopyPopoverOpen)',
    );
    expect(actionButtonsSource).toContain(
      'createAiChatPopoverVisibilityHandlers(setIsNewChatPopoverOpen)',
    );
    expect(actionButtonsSource).toContain('onOpenAutoFocus={preventAiChatPopoverAutoFocus}');
    expect(actionButtonsSource).toContain('onCloseAutoFocus={preventAiChatPopoverAutoFocus}');

    expect(askAiWidgetSource).not.toContain('const formatThreadId = useCallback');
    expect(askAiWidgetSource).not.toContain('const preventPopoverAutoFocus = useCallback');
    expect(askAiWidgetSource).not.toContain('const minHeight = 40;');
    expect(askAiWidgetSource).not.toContain('const maxHeight = 200;');
  });
});
