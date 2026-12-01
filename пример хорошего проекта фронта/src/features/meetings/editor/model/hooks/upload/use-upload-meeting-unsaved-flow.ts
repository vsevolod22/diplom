import { useCallback } from 'react';
import { toast } from 'sonner';

import { useDeleteMeeting } from '@/features/meetings/core';

interface UseUploadMeetingUnsavedFlowOptions {
  /** Идентификатор текущего upload-черновика, если он уже создан. */
  editingMeetingId: string | null;
  /** Завершает upload-сценарий и делает финальную навигацию. */
  finishFlow: (targetMeetingId?: string | null) => void;
  /** Переключает диалог подтверждения удаления черновика. */
  setUnsavedDialogOpen: (open: boolean) => void;
  /** Возвращает пользователя в review-диалог после отмены удаления. */
  setReviewDialogOpen: (open: boolean) => void;
  /** Сообщение об ошибке удаления upload-черновика. */
  deleteFailMessage: string;
}

/**
 * Инкапсулирует ветку подтверждения удаления upload-черновика.
 */
export const useUploadMeetingUnsavedFlow = ({
  editingMeetingId,
  finishFlow,
  setUnsavedDialogOpen,
  setReviewDialogOpen,
  deleteFailMessage,
}: UseUploadMeetingUnsavedFlowOptions) => {
  const { deleteMeetingAsync, isPending: isDeletingMeeting } = useDeleteMeeting();

  /** Подтверждение удаления черновика upload-встречи. */
  const handleUnsavedConfirm = useCallback(async () => {
    if (!editingMeetingId) {
      setUnsavedDialogOpen(false);
      finishFlow(null);
      return;
    }

    try {
      await deleteMeetingAsync(editingMeetingId);
    } catch {
      toast.error(deleteFailMessage);
    } finally {
      setUnsavedDialogOpen(false);
      finishFlow(null);
    }
  }, [deleteFailMessage, deleteMeetingAsync, editingMeetingId, finishFlow, setUnsavedDialogOpen]);

  /** Закрывает подтверждение удаления и возвращает пользователя в review. */
  const handleUnsavedCancel = useCallback(() => {
    setUnsavedDialogOpen(false);
    setReviewDialogOpen(true);
  }, [setReviewDialogOpen, setUnsavedDialogOpen]);

  return {
    handleUnsavedConfirm,
    handleUnsavedCancel,
    isDeletingMeeting,
  } as const;
};
