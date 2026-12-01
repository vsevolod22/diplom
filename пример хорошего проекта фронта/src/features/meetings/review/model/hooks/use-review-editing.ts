import { useCallback, useState } from 'react';

import { createEditReviewUiStore, useEditReviewUiStore } from '../store/edit-review.store';

/**
 * Управляет режимом редактирования обзора во scoped Zustand-хранилище.
 * Не принимает параметров, создаёт изолированный store на экземпляр контроллера.
 * Возвращает текущий флаг и обработчики включения/выключения.
 */
export const useReviewEditing = () => {
  const [store] = useState(createEditReviewUiStore);
  const isEditing = useEditReviewUiStore(store, (state) => state.isEditing);
  const setEditing = useEditReviewUiStore(store, (state) => state.setEditing);

  // Включает режим редактирования.
  const startEditing = useCallback(() => setEditing(true), [setEditing]);
  // Выключает режим редактирования.
  const finishEditing = useCallback(() => setEditing(false), [setEditing]);

  return {
    isEditing,
    setEditing,
    startEditing,
    finishEditing,
  };
};
