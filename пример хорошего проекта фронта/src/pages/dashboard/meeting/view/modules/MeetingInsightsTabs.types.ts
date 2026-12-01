import type { ReactNode, RefObject } from 'react';
import type { TFunction } from 'i18next';
import type { EditReviewController, MeetingCommentQuote, SelectionQuotePayload } from '@/features/meetings';

export type MeetingInsightTabValue = 'summary' | 'transcript' | 'todo';

export interface MeetingInsightsTabsProps {
  controller: EditReviewController;
  onQuoteToChat?: (quote: SelectionQuotePayload) => void;
  onSelectionEditRequest?: (quote: SelectionQuotePayload) => void;
  highlightedQuote?: MeetingCommentQuote | null;
  quoteNavigationToken?: number;
  onClearHighlight?: () => void;
  meetingId: string;
  meetingTitle?: string | null;
  meetingUrl?: string | null;
  todoIds?: string[];
  canExport?: boolean;
  notificationHighlightedTab?: Extract<MeetingInsightTabValue, 'summary' | 'transcript'> | null;
  notificationHighlightToken?: number;
  isSummaryUpdateHighlighted?: boolean;
  isTranscriptUpdateHighlighted?: boolean;
}

export interface TodoFieldPreview {
  content?: string | null;
  due?: string | null;
  assignee_users?: Array<{ full_name?: string | null; email?: string | null }> | null;
  assignee_ids?: string[] | null;
}

export interface MeetingInsightsHeaderProps {
  tabsList: ReactNode;
  activeTab: MeetingInsightTabValue;
  isEditing: boolean;
  canUseEditing: boolean;
  search: string;
  placeholder: string;
  isXs: boolean;
  canExport: boolean;
  meetingId: string;
  meetingTitle?: string | null;
  meetingUrl?: string | null;
  todoIds: string[];
  exportTriggerRef: RefObject<HTMLButtonElement | null>;
  t: TFunction<'meetings'>;
  onSearchChange: (value: string) => void;
  onCopy: () => void;
  onRequestEdit: () => void;
  onOpenExportDialog: () => void;
}
