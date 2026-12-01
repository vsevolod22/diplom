import type { ShareProvider } from '../model/hooks/useShareMeetingExport';
import type { ReactNode } from 'react';

export type ExportTab = 'summary' | 'transcript' | 'todo';

export interface ExportInsightsDialogProps {
  trigger: ReactNode;
  meetingId: string;
  meetingTitle?: string | null;
  meetingUrl?: string | null;
  todoIds?: string[];
}

export interface ExportFormState {
  provider: ShareProvider;
  title: string;
  targetUrl: string;
}

export type TodoOption = {
  id: string;
  label: string;
};
