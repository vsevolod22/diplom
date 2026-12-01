import EllipsisVertical from '@/shared/assets/icons/EllipsisVertical.svg?react';
import { Settings, Share, Trash, Users } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useState } from 'react';

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  UnsavedChangesDialog,
} from '@/shared/ui';

import { useMeetingCardActions } from '../../model/hooks/use-meeting-card-actions';
import { MeetingActionDialogs } from './MeetingActionDialogs';
import type { Meeting } from './MeetingsCard';

interface MeetingActionsCellProps {
  meeting: Meeting;
  t: TFunction<'meetings'>;
  onOpenSettings?: (meetingId: string) => void;
}

/**
 * Рендерит dropdown действий строки встречи и связанные скрытые диалоги.
 * @param meeting Текущая встреча, для которой открываются share/settings/participants/delete действия.
 * @returns JSX меню действий и подтверждения удаления встречи.
 */
export const MeetingActionsCell = ({ meeting, t, onOpenSettings }: MeetingActionsCellProps) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const {
    canDeleteMeeting,
    isDeleteDialogOpen,
    isDeletingMeeting,
    shareTriggerRef,
    participantsTriggerRef,
    openShareDialog: triggerShareDialog,
    openParticipantsDialog: triggerParticipantsDialog,
    requestDelete,
    closeDeleteDialog,
    confirmDelete,
  } = useMeetingCardActions({
    meetingId: meeting.id,
    role: meeting.role,
  });

  const openShareDialog = () => {
    setIsMenuOpen(false);
    triggerShareDialog();
  };

  const openParticipantsDialog = () => {
    setIsMenuOpen(false);
    triggerParticipantsDialog();
  };

  return (
    <>
      <MeetingActionDialogs
        meeting={meeting}
        shareTriggerRef={shareTriggerRef}
        participantsTriggerRef={participantsTriggerRef}
      />
      <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="h-8 w-8 p-0"
            onClick={(event) => {
              event.stopPropagation();
            }}
          >
            <EllipsisVertical className="size-5 light:text-black" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          forceMount
          onClick={(event) => {
            event.stopPropagation();
          }}
        >
          <DropdownMenuLabel>{t('card.actions.title')}</DropdownMenuLabel>
          <DropdownMenuItem
            className="p-0"
            onSelect={(event) => {
              event.preventDefault();
              event.stopPropagation();
              openShareDialog();
            }}
          >
            <Button size="sm" variant="primary" className="w-full justify-start gap-2">
              <Share className="size-4" />
              {t('card.actions.share')}
            </Button>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Button
              size="sm"
              variant="secondary"
              className="w-full justify-start gap-2"
              onClick={(event) => {
                event.stopPropagation();
                setIsMenuOpen(false);
                onOpenSettings?.(meeting.id);
              }}
            >
              <Settings className="size-4" />
              {t('card.actions.settings')}
            </Button>
          </DropdownMenuItem>
          <DropdownMenuItem
            className="p-0"
            onSelect={(event) => {
              event.preventDefault();
              event.stopPropagation();
              openParticipantsDialog();
            }}
          >
            <Button size="sm" variant="secondary" className="w-full justify-start gap-2">
              <Users className="size-4" />
              {t('card.actions.participants')}
            </Button>
          </DropdownMenuItem>
          {canDeleteMeeting ? (
            <DropdownMenuItem asChild>
              <Button
                size="sm"
                variant="destructive"
                className="w-full justify-start gap-2 hover:bg-destructive-hover hover:text-destructive-foreground"
                disabled={isDeletingMeeting}
                onClick={(event) => {
                  event.stopPropagation();
                  setIsMenuOpen(false);
                  requestDelete();
                }}
              >
                <Trash className="size-4" />
                {t('actions.delete')}
              </Button>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <UnsavedChangesDialog
        open={isDeleteDialogOpen}
        onConfirm={confirmDelete}
        onCancel={closeDeleteDialog}
        isProcessing={isDeletingMeeting}
        title={t('delete_dialog.title')}
        confirmLabel={t('delete_dialog.confirm')}
        cancelLabel={t('delete_dialog.cancel')}
      />
    </>
  );
};
