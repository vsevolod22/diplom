import { DashboardPageHeader } from '@/shared/ui/DashboardShell';
import { MeetingSettingsDialog } from '@/features/meetings';
import type { MeetingCommentQuote, SelectionQuotePayload } from '@/features/meetings';
import Calendar from '@/shared/assets/icons/Calendar.svg?react';
import Folder from '@/shared/assets/icons/Folder.svg?react';
import { formatParticipantsText } from '@/shared/utils';
import { cn } from '@/shared/utils';
import { Clock3 } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import TwoUsers from '@/assets/icons/TwoUsers.svg?react';
import type { MeetingDetails, MeetingRecordingAsset } from '../model/types';
import type { MeetingInsightTabValue } from './MeetingInsightsTabs.types';
import { MeetingMetaItem } from '../ui/MeetingMetaItem';
import { MobileMeetingActions } from '../ui/MobileMeetingActions';
import { MeetingReviewSection } from './MeetingReviewSection';

interface MeetingMainContentProps {
  meeting: MeetingDetails;
  recordingPlaceholder: MeetingRecordingAsset;
  defaultShareOpen: boolean;
  defaultParticipantsOpen: boolean;
  isSettingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  onOpenSettings: () => void;
  onBack: () => void;
  onQuoteToChat: (quote: SelectionQuotePayload) => void;
  highlightedQuote: MeetingCommentQuote | null;
  quoteNavigationToken: number;
  onClearHighlight: () => void;
  currentUserRole?: string | null;
  canExport: boolean;
  isTitleHighlighted?: boolean;
  isMetaHighlighted?: boolean;
  highlightedUpdateTab?: Extract<MeetingInsightTabValue, 'summary' | 'transcript'> | null;
  highlightedUpdateTabToken?: number;
  isSummaryUpdatedHighlighted?: boolean;
  isTranscriptUpdatedHighlighted?: boolean;
}

/**
 * Собирает основное содержимое страницы встречи из плеера, комментариев и review-блоков.
 * Принимает данные встречи и callbacks, возвращает JSX центральной части страницы.
 */
export const MeetingMainContent = memo(
  ({
    meeting,
    recordingPlaceholder,
    defaultShareOpen,
    defaultParticipantsOpen,
    isSettingsOpen,
    onSettingsOpenChange,
    onOpenSettings,
    onBack,
    onQuoteToChat,
    highlightedQuote,
    quoteNavigationToken,
    onClearHighlight,
    currentUserRole,
    canExport,
    isTitleHighlighted = false,
    isMetaHighlighted = false,
    highlightedUpdateTab = null,
    highlightedUpdateTabToken = 0,
    isSummaryUpdatedHighlighted = false,
    isTranscriptUpdatedHighlighted = false,
  }: MeetingMainContentProps) => {
    const projectLink = meeting.projectId ? (
      <Link
        to={`/projects/${meeting.projectId}`}
        className="rounded-sm transition-colors hover:text-text-quaternary/80 hover:underline focus-visible:underline"
      >
        {meeting.project}
      </Link>
    ) : (
      meeting.project
    );

    return (
      <>
        <DashboardPageHeader
          title={
            <span
              className={cn(
                'inline-block rounded-2xl px-3 py-2 font-semibold text-2xl transition-all duration-700 lg:text-4xl',
                isTitleHighlighted &&
                  'bg-[rgba(36,99,235,0.14)] ring-1 ring-[rgba(36,99,235,0.45)] shadow-[0_0_0_1px_rgba(36,99,235,0.2),0_0_18px_rgba(36,99,235,0.16)]',
              )}
            >
              {meeting.title}
            </span>
          }
          onBack={onBack}
          className="gap-5"
        >
          <div
            className={cn(
              'flex flex-wrap items-center gap-3.5 rounded-2xl px-3 py-2 transition-all duration-700 lg:gap-6',
              isMetaHighlighted &&
                'bg-[rgba(36,99,235,0.14)] ring-1 ring-[rgba(36,99,235,0.45)] shadow-[0_0_0_1px_rgba(36,99,235,0.2),0_0_18px_rgba(36,99,235,0.16)]',
            )}
          >
            <MeetingMetaItem
              icon={TwoUsers}
              text={formatParticipantsText(meeting.participants?.length ?? 0)}
            />
            <MeetingMetaItem icon={Calendar} text={meeting.datetime} />
            <MeetingMetaItem icon={Folder} text={projectLink} />
            <MeetingMetaItem icon={Clock3} isLucide text={meeting.duration} />
          </div>
        </DashboardPageHeader>
        <div className="mt-4 mb-4 flex flex-wrap items-center justify-between gap-3">
          <MobileMeetingActions
            meeting={meeting}
            onOpenSettings={onOpenSettings}
            defaultShareOpen={defaultShareOpen}
            defaultParticipantsOpen={defaultParticipantsOpen}
          />
          <MeetingSettingsDialog
            meetingId={meeting.id}
            open={isSettingsOpen}
            onOpenChange={onSettingsOpenChange}
            onClose={() => onSettingsOpenChange(false)}
          />
        </div>
        <MeetingReviewSection
          meeting={meeting}
          recordingPlaceholder={recordingPlaceholder}
          onQuoteToChat={onQuoteToChat}
          highlightedQuote={highlightedQuote}
          quoteNavigationToken={quoteNavigationToken}
          onClearHighlight={onClearHighlight}
          canExport={canExport}
          highlightedUpdateTab={highlightedUpdateTab}
          highlightedUpdateTabToken={highlightedUpdateTabToken}
          isSummaryUpdatedHighlighted={isSummaryUpdatedHighlighted}
          isTranscriptUpdatedHighlighted={isTranscriptUpdatedHighlighted}
        />
      </>
    );
  },
);

MeetingMainContent.displayName = 'MeetingMainContent';
