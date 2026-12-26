import { useLayoutEffect, useState } from 'react';
import type { ChatClient } from '@/shared/api/scans/llmChatClient';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { chatDraftKey, readChatDraft, saveChatDraft } from './chatDraft';
import type { ChatOperation } from './chatPresentation';

export function useScanChatDraft(status: ScanStatus, draftScope?: string) {
  const [draftKey] = useState(() => chatDraftKey(status, draftScope));
  const [question, setQuestion] = useState(() => readChatDraft(draftKey));
  const [visibleText, setVisibleText] = useState<string>();

  // Only edits from the composer supply a separate text projection for byte-limit feedback.
  function editQuestion(value: string, text?: string) {
    setVisibleText(text);
    setQuestion(value);
  }

  return { draftKey, question, visibleText, setQuestion, editQuestion };
}

// Keep the mounted draft during a send, but don't restore a possibly submitted question on navigation.
export function useChatDraftPersistence(
  client: ChatClient,
  { draftKey, question }: ReturnType<typeof useScanChatDraft>,
  operation: ChatOperation,
  pending: boolean,
) {
  useLayoutEffect(() => {
    if (draftKey && client.current()) {
      saveChatDraft(draftKey, pending && operation === 'chat' ? '' : question);
    }
  }, [client, draftKey, operation, pending, question]);
}
