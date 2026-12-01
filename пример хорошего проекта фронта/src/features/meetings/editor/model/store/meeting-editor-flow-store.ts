/**
 * Общая часть flow-состояния редактора встречи.
 * Нужна, чтобы create и upload использовали один и тот же базовый контракт.
 */
export interface MeetingEditorFlowState {
  /** Идентификатор встречи, с которой сейчас работает пользователь. */
  editingMeetingId: string | null;
  /** Открыт ли диалог проверки итогов перед завершением сценария. */
  isReviewDialogOpen: boolean;
}

/**
 * Общие действия flow-сценария редактора встречи.
 * Они совпадают у create и upload, поэтому вынесены в отдельный модуль.
 */
export interface MeetingEditorFlowActions {
  /** Устанавливает текущий `meetingId` в клиентском сценарии. */
  setEditingMeetingId: (meetingId: string | null) => void;
  /** Открывает диалог проверки итогов. */
  openReviewDialog: () => void;
  /** Явно переключает видимость review-диалога. */
  setReviewDialogOpen: (open: boolean) => void;
  /** Полностью сбрасывает flow-состояние сценария. */
  reset: () => void;
}

/** Начальное состояние общей части редактора встречи. */
export const meetingEditorFlowInitialState: MeetingEditorFlowState = {
  editingMeetingId: null,
  isReviewDialogOpen: false,
};

/**
 * Создает общие actions для editor-flow поверх конкретного Zustand-store.
 */
export const createMeetingEditorFlowActions = <TState extends MeetingEditorFlowState>(
  setState: (partial: Partial<TState>) => void,
) => ({
  setEditingMeetingId: (editingMeetingId: string | null) => {
    setState({ editingMeetingId } as Partial<TState>);
  },
  openReviewDialog: () => {
    setState({ isReviewDialogOpen: true } as Partial<TState>);
  },
  setReviewDialogOpen: (isReviewDialogOpen: boolean) => {
    setState({ isReviewDialogOpen } as Partial<TState>);
  },
});
