import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('TASK-262 useAiChat removal contract', () => {
  const sourcePath = resolve(process.cwd(), 'src/features/ai-chat/model/useAiChat.ts');
  const widgetViewPath = resolve(
    process.cwd(),
    'src/features/ai-chat/modules/AskAiWidget/use-ask-ai-widget-view.ts',
  );
  const widgetViewSource = readFileSync(widgetViewPath, 'utf8');

  it('removes the giant useAiChat integration entrypoint', () => {
    expect(existsSync(sourcePath)).toBe(false);
  });

  it('lets widget view compose bounded lifecycle owners directly', () => {
    expect(widgetViewSource).toContain(
      "import { useAiChatConversationState } from '../../model/conversation/use-ai-chat-conversation-state';",
    );
    expect(widgetViewSource).toContain(
      "import { useAiChatThreadHistory } from '../../model/conversation/use-ai-chat-thread-history';",
    );
    expect(widgetViewSource).toContain(
      "import { useAiChatThreadSession } from '../../model/store/zustand/use-ai-chat-thread-session';",
    );
    expect(widgetViewSource).toContain(
      "import { useAiChatSend } from '../../model/transport/use-ai-chat-send';",
    );
    expect(widgetViewSource).toContain("from '../../model/transport/use-ai-chat-socket-runtime';");
    expect(widgetViewSource).toContain(
      "from '../../model/transport/use-ai-chat-transport-control';",
    );
    expect(widgetViewSource).toContain('} = useAiChatConversationState();');
    expect(widgetViewSource).toContain(
      'const { setDisconnectHandler, disconnectTransportSession } = useAiChatTransportControl();',
    );
    expect(widgetViewSource).toContain('} = useAiChatThreadSession({');
    expect(widgetViewSource).toContain('useAiChatThreadHistory({');
    expect(widgetViewSource).toContain('const { connectTransportSession } = useAiChatTransport({');
    expect(widgetViewSource).toContain('const { isSending, send, retryLast } = useAiChatSend({');
    expect(widgetViewSource).toContain('enabled: open,');
    expect(widgetViewSource).toContain('syncLatest: true,');
    expect(widgetViewSource).not.toContain("import { useAiChat } from '../../model/useAiChat';");
    expect(widgetViewSource).not.toContain('resolveAiChatResponseThreadTargets({');
    expect(widgetViewSource).not.toContain('resolveIncomingDoneThreadTransition({');
    expect(widgetViewSource).not.toContain('new AiChatTransportSession(');
  });
});
