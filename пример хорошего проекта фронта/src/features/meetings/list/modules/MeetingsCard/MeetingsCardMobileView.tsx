import { ArrowRight, Loader2, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';
import { MeetingCardSkeleton } from './MeetingsCardSkeleton';
import type { Meeting, MeetingsHeaderActionType } from './MeetingsCard';
import { MobileMeetingCard } from './MobileMeetingCard';

interface MeetingsCardMobileViewProps {
  isLoading: boolean;
  isBackgroundFetching: boolean;
  isFetchingNextPage: boolean;
  cardTitle?: string;
  headerButton?: ReactNode;
  headerActionType: MeetingsHeaderActionType;
  filteredData: Meeting[];
  emptyStateText: string;
  endSlot?: ReactNode;
  onOpenMeeting: (meeting: Meeting) => void;
  onOpenSettings: (meetingId: string) => void;
  onHeaderActionClick: () => void;
  showActions: boolean;
}

export const MeetingsCardMobileView = ({
  isLoading,
  isBackgroundFetching,
  isFetchingNextPage,
  cardTitle,
  headerButton,
  headerActionType,
  filteredData,
  emptyStateText,
  endSlot,
  onOpenMeeting,
  onOpenSettings,
  onHeaderActionClick,
  showActions,
}: MeetingsCardMobileViewProps) => {
  const { t } = useTranslation('meetings');
  void isFetchingNextPage;

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: 3 }).map((_, index) => (
          <MeetingCardSkeleton key={index} />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {cardTitle ? (
        <div className="flex w-full flex-col gap-3">
          <div className="flex w-full items-center justify-between">
            <h2 className="font-semibold text-2xl">{cardTitle}</h2>
            {headerButton ?? (
              <Button type="button" className="gap-2 self-start md:self-auto" onClick={onHeaderActionClick}>
                {headerActionType === 'all' ? t('card.actions.show_all') : t('card.actions.create')}
                {headerActionType === 'add' ? (
                  <Plus className="size-4" aria-hidden="true" />
                ) : (
                  <ArrowRight className="size-4" />
                )}
              </Button>
            )}
          </div>
          {isBackgroundFetching ? (
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-text-tertiary">
              <Loader2 className="size-3.5 animate-spin" />
              {t('card.loading')}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-2.5">
        {filteredData.length === 0 ? (
          <div className="flex h-24 items-center justify-center rounded-lg bg-fill-secondary px-4">
            <p className="text-center font-medium text-text-secondary">{emptyStateText}</p>
          </div>
        ) : (
          filteredData.map((meeting) => (
            <MobileMeetingCard
              key={meeting.id}
              meeting={meeting}
              onOpenMeeting={onOpenMeeting}
              onOpenSettings={onOpenSettings}
              showActions={showActions}
            />
          ))
        )}
        {endSlot}
      </div>
    </div>
  );
};
