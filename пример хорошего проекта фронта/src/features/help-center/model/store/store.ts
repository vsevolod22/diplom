import { create } from 'zustand';

/**
 * Описывает client-only flow state help-center.
 * Не хранит server state и не дублирует RHF field values.
 */
export interface HelpCenterFlowState {
  // Открыт ли диалог обращения в поддержку.
  isSupportOpen: boolean;
  // Открывает модалку поддержки.
  openSupport: () => void;
  // Закрывает модалку поддержки.
  closeSupport: () => void;
}

const initialState: Pick<HelpCenterFlowState, 'isSupportOpen'> = {
  isSupportOpen: false,
};

/**
 * Хранит coarse-grained open/close flow модального окна help-center.
 * @returns Zustand store с состоянием открытия модалки.
 */
export const useHelpCenterFlowStore = create<HelpCenterFlowState>((set) => ({
  ...initialState,
  // Делает модалку видимой.
  openSupport: () => {
    set({ isSupportOpen: true });
  },
  // Возвращает модалку к начальному состоянию.
  closeSupport: () => {
    set(initialState);
  },
}));
