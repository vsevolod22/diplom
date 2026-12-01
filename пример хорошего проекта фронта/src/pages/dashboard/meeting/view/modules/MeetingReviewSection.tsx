import { type MeetingCommentQuote, type SelectionQuotePayload, useEditReviewController } from '@/features/meetings';
import { Card, CardContent } from '@/shared/ui';
import { memo, useCallback } from 'react';
import { MeetingInsightsTabs } from './MeetingInsightsTabs';
import { MeetingSaveBar } from '../ui/MeetingSaveBar';
import { MeetingContentSection } from './MeetingContentSection';
import type { MeetingDetails, MeetingRecordingAsset } from '../model/types';
import type { MeetingInsightTabValue } from './MeetingInsightsTabs.types';

interface MeetingReviewSectionProps {
  meeting: MeetingDetails;
  recordingPlaceholder: MeetingRecordingAsset;
  onQuoteToChat: (quote: SelectionQuotePayload) => void;
  highlightedQuote: MeetingCommentQuote | null;
  quoteNavigationToken: number;
  onClearHighlight: () => void;
  canExport: boolean;
  highlightedUpdateTab?: Extract<MeetingInsightTabValue, 'summary' | 'transcript'> | null;
  highlightedUpdateTabToken?: number;
  isSummaryUpdatedHighlighted?: boolean;
  isTranscriptUpdatedHighlighted?: boolean;
}

/**
 * Отрисовывает секцию review встречи с экспортом инсайтов и вспомогательными действиями.
 * Принимает id встречи и props экспортного диалога, возвращает JSX review-секции.
 */
export const MeetingReviewSection = memo(({
  meeting,
  recordingPlaceholder,
  onQuoteToChat,
  highlightedQuote,
  quoteNavigationToken,
  onClearHighlight,
  canExport,
  highlightedUpdateTab = null,
  highlightedUpdateTabToken = 0,
  isSummaryUpdatedHighlighted = false,
  isTranscriptUpdatedHighlighted = false,
}: MeetingReviewSectionProps) => {
  const reviewController = useEditReviewController({
    meetingId: meeting.id,
    projectId: meeting.projectId,
    enabled: true,
    isSavingExternal: false,
  });

  const handleSave = useCallback(() => {
    void reviewController.saveChanges();
  }, [reviewController]);

  return (
    <>
      <Card className="relative h-full gap-7.5 border-transparent shadow-none lg:bg-background lg:border-fill-quaternary lg:p-6 light:max-lg:bg-transparent">
        <CardContent className="flex flex-col gap-5 md:gap-7 p-0">
          <MeetingContentSection meeting={meeting} recording={meeting.recording ?? recordingPlaceholder} />
          <MeetingInsightsTabs
            controller={reviewController}
            onQuoteToChat={onQuoteToChat}
            highlightedQuote={highlightedQuote}
            quoteNavigationToken={quoteNavigationToken}
            onClearHighlight={onClearHighlight}
            meetingId={meeting.id}
            meetingTitle={meeting.title}
            meetingUrl={meeting.url}
            canExport={canExport}
            notificationHighlightedTab={highlightedUpdateTab}
            notificationHighlightToken={highlightedUpdateTabToken}
            isSummaryUpdateHighlighted={isSummaryUpdatedHighlighted}
            isTranscriptUpdateHighlighted={isTranscriptUpdatedHighlighted}
          />
        </CardContent>
      </Card>
      <MeetingSaveBar visible={reviewController.isEditing} isSaving={reviewController.isSaving} onSave={handleSave} />
    </>
  );
});

MeetingReviewSection.displayName = 'MeetingReviewSection';
