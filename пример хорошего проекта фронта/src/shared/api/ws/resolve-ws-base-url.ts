import { API_CONFIG } from '@/shared/api/config';
import { resolveWsBaseUrlCandidate } from './ws-utils';

/**
 * Описывает настройки выбора базового WS URL для текущего окружения.
 * Позволяет передать явный адрес и разрешить fallback на `window.location`.
 */
export interface ResolveWsBaseUrlOptions {
  explicitBaseUrl?: string | null;
  allowWindowLocationFallback?: boolean;
}

/**
 * Возвращает базовый WS URL из явного значения, runtime-конфига или fallback окружения.
 * Принимает опциональные настройки, возвращает итоговую строку base URL.
 */
export const resolveWsBaseUrl = (options: ResolveWsBaseUrlOptions = {}): string => {
  const { explicitBaseUrl, allowWindowLocationFallback = false } = options;

  return resolveWsBaseUrlCandidate({
    explicitBaseUrl,
    runtimeBaseUrl: API_CONFIG.WS_BASE_URL,
    allowWindowLocationFallback,
  });
};
