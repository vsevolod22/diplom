import type { MeetingEditorFlowActions, MeetingEditorFlowState } from './meeting-editor-flow-store';
import type { UploadMeetingFlowStore } from './use-upload-meeting-flow-store';

/** Возвращает `meetingId`, который сейчас закреплен за editor-flow. */
export const selectMeetingEditorEditingMeetingId = <TState extends MeetingEditorFlowState>(
  state: TState,
) => state.editingMeetingId;

/** Возвращает состояние review-диалога. */
export const selectMeetingEditorIsReviewDialogOpen = <TState extends MeetingEditorFlowState>(
  state: TState,
) => state.isReviewDialogOpen;

/** Возвращает действие установки `meetingId`. */
export const selectMeetingEditorSetEditingMeetingId = <TState extends MeetingEditorFlowActions>(
  state: TState,
) => state.setEditingMeetingId;

/** Возвращает действие открытия review-диалога. */
export const selectMeetingEditorOpenReviewDialog = <TState extends MeetingEditorFlowActions>(
  state: TState,
) => state.openReviewDialog;

/** Возвращает действие явного переключения review-диалога. */
export const selectMeetingEditorSetReviewDialogOpen = <TState extends MeetingEditorFlowActions>(
  state: TState,
) => state.setReviewDialogOpen;

/** Возвращает действие полного сброса editor-flow. */
export const selectMeetingEditorReset = <TState extends MeetingEditorFlowActions>(state: TState) =>
  state.reset;

/** Возвращает видимость диалога выбора файла в upload-сценарии. */
export const selectUploadMeetingIsUploadDialogOpen = (state: UploadMeetingFlowStore) =>
  state.isUploadDialogOpen;

/** Возвращает действие открытия диалога выбора файла. */
export const selectUploadMeetingOpenUploadDialog = (state: UploadMeetingFlowStore) =>
  state.openUploadDialog;

/** Возвращает действие переключения диалога выбора файла. */
export const selectUploadMeetingSetUploadDialogOpen = (state: UploadMeetingFlowStore) =>
  state.setUploadDialogOpen;

/** Возвращает состояние диалога подтверждения удаления черновика. */
export const selectUploadMeetingIsUnsavedDialogOpen = (state: UploadMeetingFlowStore) =>
  state.isUnsavedDialogOpen;

/** Возвращает действие переключения диалога подтверждения удаления черновика. */
export const selectUploadMeetingSetUnsavedDialogOpen = (state: UploadMeetingFlowStore) =>
  state.setUnsavedDialogOpen;

/** Возвращает флаг пропуска предупреждения о несохраненных изменениях. */
export const selectUploadMeetingSkipUnsavedPrompt = (state: UploadMeetingFlowStore) =>
  state.skipUnsavedPrompt;

/** Возвращает действие установки флага пропуска предупреждения. */
export const selectUploadMeetingMarkSkipUnsavedPrompt = (state: UploadMeetingFlowStore) =>
  state.markSkipUnsavedPrompt;

/** Возвращает действие снятия флага пропуска предупреждения. */
export const selectUploadMeetingClearSkipUnsavedPrompt = (state: UploadMeetingFlowStore) =>
  state.clearSkipUnsavedPrompt;
