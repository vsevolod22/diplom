import { useCallback, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { useDeleteMeeting } from '@/features/meetings/core';

interface UseDraftMeetingGuardOptions {
  /** Черновик, полученный при входе в сценарий. */
  initialDraftId: string | null;
  /** Действие «отмена» после подтверждения удаления черновика. */
  onCancelNavigation: () => void;
  /** Действие «назад» после подтверждения удаления черновика. */
  onBackNavigation: () => void;
}

interface UseDraftMeetingGuardResult {
  /** Ссылка на текущий черновик, чтобы другие хуки могли его обновлять. */
  draftMeetingIdRef: RefObject<string | null>;
  /** Запрос отмены сценария с учетом проверки на черновик. */
  requestCancel: () => void;
  /** Запрос возврата назад с учетом проверки на черновик. */
  requestBack: () => void;
  /** Привязки для диалога подтверждения удаления черновика. */
  dialogProps: {
    /** Открыт ли диалог подтверждения удаления черновика. */
    open: boolean;
    /** Подтверждает удаление черновика и продолжает отложенное действие. */
    onConfirm: () => void;
    /** Закрывает диалог без удаления черновика. */
    onCancel: () => void;
    /** Идет ли сейчас запрос удаления черновика. */
    isProcessing: boolean;
  };
  /** Явно очищает ссылку на черновик после успешного сохранения. */
  resetDraft: () => void;
}

/**
 * Навигационный guard для create-сценария:
 * при попытке выхода удаляет черновик встречи после подтверждения пользователя.
 */
export const useDraftMeetingGuard = ({
  initialDraftId,
  onCancelNavigation,
  onBackNavigation,
}: UseDraftMeetingGuardOptions): UseDraftMeetingGuardResult => {
  const draftMeetingIdRef = useRef<string | null>(initialDraftId);

  const [isDraftDeleteDialogOpen, setIsDraftDeleteDialogOpen] = useState(false);
  const [pendingDraftAction, setPendingDraftAction] = useState<'cancel' | 'back' | null>(null);
  const [isDeletingDraft, setIsDeletingDraft] = useState(false);

  const { deleteMeetingAsync } = useDeleteMeeting();

  const requestCancel = useCallback(() => {
    if (draftMeetingIdRef.current) {
      setPendingDraftAction('cancel');
      setIsDraftDeleteDialogOpen(true);
      return;
    }
    onCancelNavigation();
  }, [onCancelNavigation]);

  const requestBack = useCallback(() => {
    if (draftMeetingIdRef.current) {
      setPendingDraftAction('back');
      setIsDraftDeleteDialogOpen(true);
      return;
    }
    onBackNavigation();
  }, [onBackNavigation]);

  const handleConfirm = useCallback(async () => {
    if (!draftMeetingIdRef.current) {
      setIsDraftDeleteDialogOpen(false);
      setPendingDraftAction(null);
      return;
    }

    setIsDeletingDraft(true);
    try {
      await deleteMeetingAsync(draftMeetingIdRef.current);
      draftMeetingIdRef.current = null;
    } finally {
      setIsDeletingDraft(false);
      setIsDraftDeleteDialogOpen(false);

      if (pendingDraftAction === 'cancel') {
        onCancelNavigation();
      } else if (pendingDraftAction === 'back') {
        onBackNavigation();
      }

      setPendingDraftAction(null);
    }
  }, [deleteMeetingAsync, onBackNavigation, onCancelNavigation, pendingDraftAction]);

  const handleDismiss = useCallback(() => {
    if (isDeletingDraft) {
      return;
    }

    setIsDraftDeleteDialogOpen(false);
    setPendingDraftAction(null);
  }, [isDeletingDraft]);

  const resetDraft = useCallback(() => {
    draftMeetingIdRef.current = null;
  }, []);

  return {
    draftMeetingIdRef,
    requestCancel,
    requestBack,
    dialogProps: {
      open: isDraftDeleteDialogOpen,
      onConfirm: handleConfirm,
      onCancel: handleDismiss,
      isProcessing: isDeletingDraft,
    },
    resetDraft,
  };
};
