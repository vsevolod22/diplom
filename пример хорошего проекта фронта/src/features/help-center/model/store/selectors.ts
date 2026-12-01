import type { HelpCenterFlowState } from './store';

// Селекторы help-center store экспортируются отдельно, чтобы компоненты подписывались точечно.
/**
 * Возвращает флаг открытия support-модалки.
 */
export const selectHelpCenterIsSupportOpen = (state: HelpCenterFlowState) => state.isSupportOpen;

/**
 * Возвращает action открытия support-модалки.
 */
export const selectHelpCenterOpenSupport = (state: HelpCenterFlowState) => state.openSupport;

/**
 * Возвращает action закрытия support-модалки.
 */
export const selectHelpCenterCloseSupport = (state: HelpCenterFlowState) => state.closeSupport;
