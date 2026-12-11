import { useSyncExternalStore } from 'react';
import { scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';

import type { ChatClient } from '@/shared/api/scans/llmChatClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { ChatView } from '../ChatView/ChatView';
import { useScanChat } from '../../model/useScanChat';

type Props = {
  status: ScanStatus;
  transport?: ScanTransport;
  client?: ChatClient;
  loadSources?: (signal: AbortSignal) => Promise<import('@/shared/api/scans/llmSummaryClient').SummarySource[]>;
  onNavigateSource?: ReportSourceNavigate;
  visible?: boolean;
};

export function ScanChatPanel(props: Props) {
  const session = useSyncExternalStore(subscribeScanSession, scanSessionKey, scanSessionKey);

  // Local drafts belong to this session and report, not to background preference snapshots.
  return (
    <ChatScope
      key={JSON.stringify([session, props.status])}
      {...props}
    />
  );
}

function ChatScope({ onNavigateSource, visible = true, ...props }: Props) {
  const chat = useScanChat({ ...props, visible });
  return <ChatView {...chat} onNavigateSource={onNavigateSource} visible={visible} />;
}
