import { useSyncExternalStore } from 'react';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';

import type { ChatClient } from '@/shared/api/scans/llmChatClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { ChatView } from './ChatView';
import { useScanChat } from '../model/useScanChat';

type Props = { status: ScanStatus; transport: ScanTransport; client?: ChatClient; onNavigateSource?: ReportSourceNavigate };
const sessionKey = () => JSON.stringify(scanSession());
export function ScanChatPanel(props: Props) {
  const session = useSyncExternalStore(subscribeScanSession, sessionKey, sessionKey);

  // Local drafts belong to this session and report, not to background preference snapshots.
  return (
    <ChatScope
      key={JSON.stringify([session, props.status])}
      {...props}
    />
  );
}

function ChatScope({ onNavigateSource, ...props }: Props) {
  const chat = useScanChat(props);
  return <ChatView {...chat} onNavigateSource={onNavigateSource} />;
}
