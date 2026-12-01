import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { resolveAskAiWidgetSessionLabels } from '../ai-chat.constants';
import { HeaderBar } from '../ChatHeader/HeaderBar';
import { ActionButtons } from '../ChatConversation/ActionButtons';
import { MessagesPane } from '../ChatConversation/MessagesPane';
import { ChatInput } from '../ChatComposer/ChatInput';
import { ThreadsPane } from '../ChatThreads/ThreadsPane';
import { useAskAiWidgetView } from './use-ask-ai-widget-view';

interface AskAiWidgetSessionProps {
  open: boolean;
  onClose: () => void;
  className?: string;
  title?: string;
  endpoint?: string | null;
  meetingId?: string | null;
  projectId?: string | null;
  tenantId?: string | null;
  accessToken?: string | null;
  userId?: string | null;
}

export const AskAiWidgetSession = ({
  open,
  onClose,
  className,
  title,
  endpoint,
  meetingId,
  projectId,
  tenantId,
  accessToken,
  userId,
}: AskAiWidgetSessionProps) => {
  const { t } = useTranslation('ai-chat');
  const [isCopySuccess, setIsCopySuccess] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'threads'>('chat');
  const copyResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const widgetView = useAskAiWidgetView({
    open,
    activeTab,
    accessToken,
    endpoint,
    userId,
    meetingId,
    projectId,
    tenantId,
  });
  const {
    threadId,
    status,
    error,
    isSending,
    send,
    retryLast,
    canRetry,
    reloadSession,
    resetSession,
    selectThread,
  } = widgetView;
  const { threadIds, isThreadsLoading, lastAssistantMessage, latestStatusMessage, visibleMessages } =
    widgetView;
  const { isConnecting, isInputDisabled } = widgetView;
  const { headerTitle, headerActionLabel, newChatLabel, copySuccessLabel } = resolveAskAiWidgetSessionLabels(
    t,
    { title, activeTab },
  );

  const handleCopyLastAnswer = useCallback(async () => {
    if (!lastAssistantMessage?.text || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }

    try {
      await navigator.clipboard.writeText(lastAssistantMessage.text);
      toast.success(copySuccessLabel);
      setIsCopySuccess(true);
      if (copyResetRef.current) {
        clearTimeout(copyResetRef.current);
      }
      copyResetRef.current = setTimeout(() => setIsCopySuccess(false), 1500);
    } catch {
      // noop
    }
  }, [copySuccessLabel, lastAssistantMessage?.text]);

  useEffect(() => {
    return () => {
      if (copyResetRef.current) {
        clearTimeout(copyResetRef.current);
      }
    };
  }, []);

  const handleToggleTab = useCallback(() => {
    setActiveTab((prev) => (prev === 'threads' ? 'chat' : 'threads'));
  }, []);

  const handleSelectThread = useCallback(
    (id: string) => {
      selectThread(id);
      setActiveTab('chat');
    },
    [selectThread],
  );

  const handleStartNewChat = useCallback(() => {
    resetSession();
    setActiveTab('chat');
  }, [resetSession]);

  return (
    <div
      className={cn(
        'chat-widget fixed right-3 md:right-6 bottom-6 z-40 flex h-[640px] w-[480px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-4xl border border-fill-quaternary bg-background shadow-2xl',
        open && 'open',
        className,
      )}
      aria-hidden={!open}
    >
      <HeaderBar
        titleText={headerTitle}
        onClose={onClose}
        actions={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 rounded-xl border border-fill-quaternary bg-fill-secondary px-3 text-xs font-semibold text-text-tertiary"
            onClick={handleToggleTab}
          >
            {headerActionLabel}
          </Button>
        }
      />

      {activeTab === 'threads' ? (
        <ThreadsPane
          threadIds={threadIds}
          activeThreadId={threadId}
          isLoading={isThreadsLoading}
          onSelectThread={handleSelectThread}
        />
      ) : (
        <MessagesPane
          visibleMessages={visibleMessages}
          latestStatusMessage={latestStatusMessage}
          isSending={isSending}
          isConnecting={isConnecting}
          status={status}
          error={error}
          onReload={reloadSession}
        />
      )}

      <div className="flex flex-col gap-3 border-t border-fill-quaternary px-5 py-4">
        {activeTab === 'threads' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 rounded-xl border border-fill-quaternary bg-fill-secondary px-3 text-sm font-semibold text-text-tertiary"
            onClick={handleStartNewChat}
          >
            {newChatLabel}
          </Button>
        ) : (
          <>
            <ActionButtons
              lastAssistantMessage={lastAssistantMessage}
              onCopy={handleCopyLastAnswer}
              onRetry={retryLast}
              onReset={resetSession}
              canRetry={canRetry}
              isCopySuccess={isCopySuccess}
            />
            <ChatInput
              isSending={isSending}
              isInputDisabled={isInputDisabled}
              onSend={send}
            />
          </>
        )}
      </div>
    </div>
  );
};
