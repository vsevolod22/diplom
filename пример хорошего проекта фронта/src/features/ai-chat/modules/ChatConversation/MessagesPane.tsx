import { memo, useCallback, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import Logo from '@/assets/icons/logo.svg?react';
import { Message, MessageContent } from '@/shared/ui/Message/Message';
import { ShimmeringText } from '@/shared/ui/ShimmeringText/ShimmeringText';
import { Button } from '@/shared/ui';
import type { AiChatConnectionStatus, AiChatUiMessage } from '../../model/types';
import { resolveAiChatMessagesPaneLabels } from '../ai-chat.constants';
import { AnimatedAssistantText } from './AnimatedAssistantText';

interface MessagesPaneProps {
  visibleMessages: AiChatUiMessage[];
  latestStatusMessage: AiChatUiMessage | null;
  isSending: boolean;
  isConnecting: boolean;
  status: AiChatConnectionStatus;
  error: string | null;
  onReload: () => void;
}

const renderMessageContent = (message: AiChatUiMessage, onProgress: () => void) => {
  if (message.role === 'error') {
    return (
      <Message key={message.id} from="assistant">
        <MessageContent
          variant="flat"
          className="border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          {message.text}
        </MessageContent>
      </Message>
    );
  }

  if (message.role === 'assistant') {
    return (
      <Message key={message.id} from="assistant">
        <MessageContent
          variant="flat"
          className="bg-[var(--comment-card-bg)] px-4 py-3 text-base font-medium leading-6 text-text-tertiary"
        >
          <AnimatedAssistantText
            messageId={message.id}
            text={message.text}
            onProgress={onProgress}
            shouldAnimate={!message.disableAnimation}
          />
        </MessageContent>
      </Message>
    );
  }

  return (
    <Message key={message.id} from="user">
      <MessageContent
        variant="contained"
        className="!bg-fill-secondary text-sm font-semibold !text-text-tertiary group-[.is-user]:!bg-fill-secondary group-[.is-user]:!text-text-tertiary"
      >
        {message.text}
      </MessageContent>
    </Message>
  );
};

export const MessagesPane = memo(
  ({
    visibleMessages,
    latestStatusMessage,
    isSending,
    isConnecting,
    status,
    error,
    onReload,
  }: MessagesPaneProps) => {
    const { t } = useTranslation('ai-chat');
    const listRef = useRef<HTMLDivElement | null>(null);
    const { emptyTitle, typingLabel, connectingLabel, connectionLostLabel, reloadLabel } =
      resolveAiChatMessagesPaneLabels(t);

    const scrollToBottom = useCallback(() => {
      const node = listRef.current;
      if (!node) {
        return;
      }

      const nextTop = node.scrollHeight;
      window.requestAnimationFrame(() => {
        node.scrollTo({ top: nextTop, behavior: 'smooth' });
      });
    }, []);

    useEffect(() => {
      scrollToBottom();
    }, [isSending, latestStatusMessage, scrollToBottom, visibleMessages]);

    return (
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        {visibleMessages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-fill-tertiary">
              <Logo className="size-10 fill-foreground" />
            </div>
            <div className="text-lg font-medium text-text-secondary">{emptyTitle}</div>
          </div>
        ) : (
          visibleMessages.map((message) => renderMessageContent(message, scrollToBottom))
        )}

        {isSending ? (
          <Message from="assistant">
            <MessageContent variant="flat" className="bg-transparent px-0 py-0 text-sm text-text-secondary">
              <ShimmeringText text={typingLabel} duration={1.1} repeatDelay={0.5} startOnView={false} />
            </MessageContent>
          </Message>
        ) : null}

        {!isSending && latestStatusMessage ? (
          <Message key={latestStatusMessage.id} from="assistant">
            <MessageContent variant="flat" className="bg-transparent px-0 py-0 text-sm text-text-secondary">
              <ShimmeringText
                text={latestStatusMessage.text}
                duration={1.2}
                repeatDelay={0.8}
                startOnView={false}
              />
            </MessageContent>
          </Message>
        ) : null}

        {isConnecting ? (
          <div className="flex items-center gap-2 text-sm font-semibold text-text-secondary">
            <Loader2 className="size-4 animate-spin" />
            {connectingLabel}
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="rounded-2xl border border-fill-quaternary bg-fill-secondary p-4 text-left">
            <div className="text-base font-medium text-text-tertiary">{connectionLostLabel}</div>
            <Button
              type="button"
              variant="primary"
              size="md"
              className="mt-3 h-9 w-full justify-center"
              onClick={onReload}
            >
              {reloadLabel}
            </Button>
          </div>
        ) : null}

        {error && status !== 'error' ? (
          <div className="rounded-2xl border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        ) : null}
      </div>
    );
  },
);

MessagesPane.displayName = 'MessagesPane';
