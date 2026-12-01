import { createStore, useStore } from 'zustand';

interface EditReviewUiState {
  isEditing: boolean;
  setEditing: (value: boolean) => void;
}

export const createEditReviewUiStore = () =>
  createStore<EditReviewUiState>()((set) => ({
    isEditing: false,
    setEditing(value) {
      set({ isEditing: value });
    },
  }));

export type EditReviewUiStoreApi = ReturnType<typeof createEditReviewUiStore>;

export const useEditReviewUiStore = <T>(
  store: EditReviewUiStoreApi,
  selector: (state: EditReviewUiState) => T,
) => useStore(store, selector);
