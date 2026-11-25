import { useSyncExternalStore } from 'react';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { useReportPreferences } from '@/shared/api/preferences/reportPreferences';
import type { ChatClient } from '@/shared/api/scans/llmChatClient';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import type { ReportSourceNavigate } from './reportSourceNavigation';
import { ChatView } from './chat/ChatView';
import { useScanChat } from './chat/useScanChat';

type Props = { status: ScanStatus; transport: ScanTransport; client?: ChatClient; onNavigateSource?: ReportSourceNavigate };
const sessionKey = () => JSON.stringify(scanSession());
export function ScanChatPanel(props: Props) {
  const session = useSyncExternalStore(subscribeScanSession, sessionKey, sessionKey);
  const preferences = useReportPreferences();
  // Session, report and preference changes fence drafts and pending explicit submissions.
  return (
    <ChatScope
      key={JSON.stringify([session, props.status, preferences])}
      {...props}
      preferences={preferences}
    />
  );
}

function ChatScope({ onNavigateSource, ...props }: Props & { preferences: ReturnType<typeof useReportPreferences> }) {
  const chat = useScanChat(props);
  return <ChatView {...chat} onNavigateSource={onNavigateSource} />;
}
