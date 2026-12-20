import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';

import type { ChatClient } from '@/shared/api/scans/llmChatClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { ChatView } from '../ChatView/ChatView';
import { useScanChat } from '../../model/useScanChat';

export type ScanChatDraftRequest = { id: number; text: string };
type Props = {
  status: ScanStatus;
  transport?: ScanTransport;
  client?: ChatClient;
  loadSources?: (
    signal: AbortSignal,
  ) => Promise<import('@/shared/api/scans/llmSummaryClient').SummarySource[]>;
  onNavigateSource?: ReportSourceNavigate;
  onShowScore?: () => boolean;
  onDraftChange?: (hasDraft: boolean) => void;
  draftRequest?: ScanChatDraftRequest | null;
  draftScope?: string;
  visible?: boolean;
};

export function ScanChatPanel(props: Props) {
  const session = useSyncExternalStore(subscribeScanSession, scanSessionKey, scanSessionKey);

  // Local drafts belong to this session and report, not to background preference snapshots.
  return <ChatScope key={JSON.stringify([session, props.status, props.draftScope])} {...props} />;
}

function ChatScope({
  onNavigateSource,
  onShowScore,
  onDraftChange,
  draftRequest,
  visible = true,
  ...props
}: Props) {
  const chat = useScanChat({ ...props, visible });
  const appliedDraft = useRef<number | null>(null);
  const autoDraftRef = useRef<string | null>(null);
  const hasDraft = !(chat.pending && chat.operation === 'chat') && chat.question.trim().length > 0;
  useLayoutEffect(() => {
    onDraftChange?.(hasDraft);
  }, [hasDraft, onDraftChange]);
  useLayoutEffect(() => {
    if (!draftRequest || appliedDraft.current === draftRequest.id) {
      return;
    }

    appliedDraft.current = draftRequest.id;
    const current = chat.question;
    const manualDraft = current.trim().length > 0 && current !== autoDraftRef.current;

    if (!manualDraft && current !== draftRequest.text) {
      autoDraftRef.current = draftRequest.text;
      chat.setQuestion(draftRequest.text);
    }

    chat.questionInput.current?.focus();
  }, [chat, draftRequest]);
  useLayoutEffect(() => () => onDraftChange?.(false), [onDraftChange]);
  const autoDraft = !!autoDraftRef.current && chat.question === autoDraftRef.current;

  return (
    <ChatView
      {...chat}
      autoDraft={autoDraft}
      onNavigateSource={onNavigateSource}
      onShowScore={onShowScore}
      visible={visible}
    />
  );
}
