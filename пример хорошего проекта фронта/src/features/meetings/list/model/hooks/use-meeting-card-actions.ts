import { useRef, useState } from 'react';
import { useDeleteMeeting } from '@/features/meetings/core';

export const canDeleteMeetingByRole = (role?: string | null): boolean =>
  role === 'super_admin' || role === 'admin';

type UseMeetingCardActionsParams = {
  meetingId: string;
  role?: string | null;
};

export const useMeetingCardActions = ({ meetingId, role }: UseMeetingCardActionsParams) => {
  const shareTriggerRef = useRef<HTMLButtonElement | null>(null);
  const participantsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const { deleteMeetingAsync, isPending: isDeletingMeeting } = useDeleteMeeting();
  const canDeleteMeeting = canDeleteMeetingByRole(role);

  const openShareDialog = () => {
    shareTriggerRef.current?.click();
  };

  const openParticipantsDialog = () => {
    window.setTimeout(() => {
      participantsTriggerRef.current?.click();
    }, 0);
  };

  const requestDelete = (): boolean => {
    if (!canDeleteMeeting) {
      return false;
    }

    setIsDeleteDialogOpen(true);
    return true;
  };

  const closeDeleteDialog = () => {
    setIsDeleteDialogOpen(false);
  };

  const confirmDelete = () => {
    void deleteMeetingAsync(meetingId)
      .catch(() => undefined)
      .finally(() => {
        closeDeleteDialog();
      });
  };

  return {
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
  };
};
