import { create } from 'zustand';

import {
  createMeetingEditorFlowActions,
  meetingEditorFlowInitialState,
  type MeetingEditorFlowActions,
  type MeetingEditorFlowState,
} from './meeting-editor-flow-store';

/** Полный контракт create-сценария поверх общей базы editor-flow. */
export interface CreateMeetingFlowStore extends MeetingEditorFlowState, MeetingEditorFlowActions {}

/** Базовое состояние create-сценария, не зависящее от роутинга и формы. */
const initialState: MeetingEditorFlowState = meetingEditorFlowInitialState;

/**
 * Flow-стор сценария создания/редактирования встречи.
 * Хранит только клиентские переключатели сценария, без данных формы и сервера.
 */
export const useCreateMeetingFlowStore = create<CreateMeetingFlowStore>((set) => ({
  ...initialState,
  ...createMeetingEditorFlowActions<CreateMeetingFlowStore>(set),
  reset: () => {
    set(initialState);
  },
}));
