import { useTranslation } from 'react-i18next';
import { Button, Card, UnsavedChangesDialog } from '@/shared/ui';
import { useOnClickOutside } from '@/shared/hooks';
import { cn } from '@/shared/utils';
import { Calendar, Clock, MoreVertical, Trash } from 'lucide-react';
import { useRef, useState } from 'react';
import { useMeetingCardActions } from '../../model/hooks/use-meeting-card-actions';
import { MeetingActionDialogs } from './MeetingActionDialogs';
import { MobileParticipants } from './MobileParticipants';
import type { Meeting } from './MeetingsCard';

interface MobileMeetingCardProps {
  meeting: Meeting;
  onOpenMeeting: (meeting: Meeting) => void;
  onOpenSettings: (meetingId: string) => void;
  showActions: boolean;
}

/**
 * Показывает mobile-карточку встречи с локальным меню действий и связанными диалогами.
 * @param meeting Данные встречи для карточки, меню и навигации.
 * @returns JSX мобильной карточки списка встреч.
 */
export const MobileMeetingCard = ({
  meeting,
  onOpenMeeting,
  onOpenSettings,
  showActions,
}: MobileMeetingCardProps) => {
  const { t } = useTranslation('meetings');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useOnClickOutside<HTMLDivElement>(() => setIsMenuOpen(false));
  // Блокирует ghost-click по карточке сразу после закрытия модалки действия.
  const ignoreCardClickRef = useRef(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
  const {
    canDeleteMeeting,
    isDeleteDialogOpen,
    isDeletingMeeting,
    shareTriggerRef,
    participantsTriggerRef,
    openShareDialog,
    openParticipantsDialog,
    requestDelete,
    closeDeleteDialog,
    confirmDelete,
  } = useMeetingCardActions({
    meetingId: meeting.id,
    role: meeting.role,
  });

  const handleMenuClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsMenuOpen((prev) => !prev);
  };

  const handleShareClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsMenuOpen(false);
    openShareDialog();
  };

  const handleSettingsClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsMenuOpen(false);
    onOpenSettings(meeting.id);
  };

  const handleParticipantsClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsMenuOpen(false);
    openParticipantsDialog();
  };

  const handleDeleteClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsMenuOpen(false);
    requestDelete();
  };

  const handleCardClick = (event: React.MouseEvent) => {
    if (isMenuOpen || ignoreCardClickRef.current || isShareOpen || isParticipantsOpen) {
      event.stopPropagation();
      return;
    }
    onOpenMeeting(meeting);
  };

  // После закрытия dialog ненадолго гасит повторный click, чтобы карточка не открывалась следом.
  const createDialogOpenChangeHandler = (setOpen: (open: boolean) => void) => (open: boolean) => {
    setOpen(open);

    if (!open) {
      ignoreCardClickRef.current = true;
      window.setTimeout(() => {
        ignoreCardClickRef.current = false;
      }, 200);
    }
  };

  return (
    <Card
      className="h-full w-full justify-between cursor-pointer gap-2.5 border-fill-quaternary bg-fill-secondary light:bg-white px-4 py-3.5"
      onClick={handleCardClick}
    >
      {showActions ? (
        <MeetingActionDialogs
          meeting={meeting}
          shareTriggerRef={shareTriggerRef}
          participantsTriggerRef={participantsTriggerRef}
          onShareOpenChange={createDialogOpenChangeHandler(setIsShareOpen)}
          onParticipantsOpenChange={createDialogOpenChangeHandler(setIsParticipantsOpen)}
        />
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-base text-text-quaternary">{meeting.title}</h3>
        {showActions ? (
          <div className="relative" ref={menuRef}>
            <Button
              onClick={handleMenuClick}
              variant="ghost"
              size="icon-sm"
              className="h-6 w-6 hover:bg-fill-quaternary"
            >
              <MoreVertical className="h-5 w-5 text-text-tertiary" strokeWidth={2} />
            </Button>

            {isMenuOpen && (
              <div className="absolute top-8 right-0 z-10 flex w-40 flex-col overflow-hidden rounded-lg bg-fill-secondary shadow-lg outline outline-1 outline-fill-quaternary">
                <Button
                  onClick={handleShareClick}
                  variant="ghost"
                  className="h-auto justify-start gap-2 rounded-none px-3 py-2.5 hover:bg-fill-tertiary"
                >
                  <span className="font-inter font-medium text-sm text-text-tertiary">
                    {t('card.actions.share')}
                  </span>
                </Button>
                <Button
                  onClick={handleSettingsClick}
                  variant="ghost"
                  className="h-auto justify-start gap-2 rounded-none px-3 py-2.5 hover:bg-fill-tertiary"
                >
                  <span className="font-inter font-medium text-sm text-text-tertiary">
                    {t('card.actions.settings')}
                  </span>
                </Button>
                <Button
                  onClick={handleParticipantsClick}
                  variant="ghost"
                  className="h-auto justify-start gap-2 rounded-none px-3 py-2.5 hover:bg-fill-tertiary"
                >
                  <span className="font-inter font-medium text-sm text-text-tertiary">
                    {t('card.actions.participants')}
                  </span>
                </Button>
                {canDeleteMeeting ? (
                  <Button
                    onClick={handleDeleteClick}
                    variant="ghost"
                    disabled={isDeletingMeeting}
                    className="h-auto justify-start gap-2 rounded-none px-3 py-2.5 text-destructive hover:bg-fill-tertiary hover:text-destructive"
                  >
                    <Trash className="h-4 w-4 text-destructive" />
                    <span className="font-inter font-medium text-sm">{t('actions.delete')}</span>
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>
      <div className={cn('flex items-center gap-3 text-text-secondary')}>
        <div className="flex items-center gap-1">
          <Calendar className="size-4" />
          <span className="font-medium text-xs leading-4">{meeting.dateLabel}</span>
        </div>
        <div className="flex items-center gap-1">
          <Clock className="size-4" />
          <span className="font-medium text-xs leading-4">{meeting.timeLabel}</span>
        </div>
      </div>
      {meeting.project && (
        <div className="flex items-center justify-between">
          <div className="flex h-6 items-center rounded-md bg-button-secondary px-3 py-0.5">
            <span className="font-medium text-text-quaternary text-xs leading-4">{meeting.project}</span>
          </div>
          <MobileParticipants participants={meeting.participants} />
        </div>
      )}
      {showActions ? (
        <UnsavedChangesDialog
          open={isDeleteDialogOpen}
          onConfirm={confirmDelete}
          onCancel={closeDeleteDialog}
          isProcessing={isDeletingMeeting}
          title={t('delete_dialog.title')}
          confirmLabel={t('delete_dialog.confirm')}
          cancelLabel={t('delete_dialog.cancel')}
        />
      ) : null}
    </Card>
  );
};
