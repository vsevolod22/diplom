import { create } from 'zustand';

import {
  createMeetingEditorFlowActions,
  meetingEditorFlowInitialState,
  type MeetingEditorFlowActions,
  type MeetingEditorFlowState,
} from './meeting-editor-flow-store';

export interface UploadMeetingFlowStore extends MeetingEditorFlowState, MeetingEditorFlowActions {
  /** Видимость диалога выбора файла. */
  isUploadDialogOpen: boolean;
  /** Видимость подтверждения удаления черновика. */
  isUnsavedDialogOpen: boolean;
  /** Пропускать ли предупреждение о несохраненных изменениях на текущем шаге. */
  skipUnsavedPrompt: boolean;
  /** Устанавливает текущий `meetingId` для flow-сценария. */
  setEditingMeetingId: (meetingId: string | null) => void;
  /** Открывает диалог проверки итогов. */
  openReviewDialog: () => void;
  /** Явно переключает диалог проверки итогов. */
  setReviewDialogOpen: (open: boolean) => void;
  /** Открывает диалог выбора файла. */
  openUploadDialog: () => void;
  /** Явно переключает диалог выбора файла. */
  setUploadDialogOpen: (open: boolean) => void;
  /** Явно переключает диалог подтверждения удаления черновика. */
  setUnsavedDialogOpen: (open: boolean) => void;
  /** Отмечает, что следующее закрытие review-диалога не должно показывать предупреждение. */
  markSkipUnsavedPrompt: () => void;
  /** Сбрасывает флаг пропуска предупреждения о несохраненных изменениях. */
  clearSkipUnsavedPrompt: () => void;
}

/** Базовое состояние upload-сценария. */
const initialState: Pick<
  UploadMeetingFlowStore,
  | 'editingMeetingId'
  | 'isReviewDialogOpen'
  | 'isUploadDialogOpen'
  | 'isUnsavedDialogOpen'
  | 'skipUnsavedPrompt'
> = {
  ...meetingEditorFlowInitialState,
  isUploadDialogOpen: false,
  isUnsavedDialogOpen: false,
  skipUnsavedPrompt: false,
};

/**
 * Flow-стор загрузки встречи: хранит только оркестрацию экрана и диалогов.
 */
export const useUploadMeetingFlowStore = create<UploadMeetingFlowStore>((set) => ({
  ...initialState,
  ...createMeetingEditorFlowActions<UploadMeetingFlowStore>(set),
  openUploadDialog: () => {
    set({ isUploadDialogOpen: true });
  },
  setUploadDialogOpen: (isUploadDialogOpen) => {
    set({ isUploadDialogOpen });
  },
  setUnsavedDialogOpen: (isUnsavedDialogOpen) => {
    set({ isUnsavedDialogOpen });
  },
  markSkipUnsavedPrompt: () => {
    set({ skipUnsavedPrompt: true });
  },
  clearSkipUnsavedPrompt: () => {
    set({ skipUnsavedPrompt: false });
  },
  reset: () => {
    set(initialState);
  },
}));
