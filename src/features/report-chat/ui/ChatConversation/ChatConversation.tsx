import type { ReactNode } from 'react';
import { Message, TypingIndicator } from '@chatscope/chat-ui-kit-react';
import '@chatscope/chat-ui-kit-styles/dist/default/styles.min.css';
import type { ChatRequestPhase } from '../../model/chatPresentation';
import '@/shared/ui/safe-markdown/chat-conversation.css';

export function ChatBubble({
  direction,
  children,
}: {
  direction: 'incoming' | 'outgoing';
  children: ReactNode;
}) {
  return (
    <Message className="scan-chat-bubble" model={{ direction, position: 'single', type: 'custom' }}>
      <Message.CustomContent>{children}</Message.CustomContent>
    </Message>
  );
}

export function ChatThinking({ phase }: { phase: ChatRequestPhase }) {
  const isVerifying = phase === 'verifying';

  return (
    <div className="scan-chat-thinking" role="status" aria-live="polite" aria-atomic="true">
      {isVerifying ? null : (
        <span aria-hidden="true">
          <TypingIndicator content="" />
        </span>
      )}
      <span>
        {isVerifying
          ? 'Сверяем переписку…'
          : phase === 'checking'
            ? 'Проверяем доступ к чату…'
            : 'ИИ готовит ответ'}
      </span>
    </div>
  );
}
