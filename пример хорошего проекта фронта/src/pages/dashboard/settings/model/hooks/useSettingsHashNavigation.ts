import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SETTINGS_HASH_SCROLL_RETRY_DELAYS = [0, 160, 420, 900] as const;

/**
 * Синхронизирует hash-навигацию `/settings#section` с прокруткой к нужному разделу.
 */
export const useSettingsHashNavigation = (): void => {
  const { hash } = useLocation();

  useEffect(() => {
    const targetSectionId = hash.slice(1);

    if (!targetSectionId) {
      return;
    }

    const scrollToSection = () => {
      document.getElementById(targetSectionId)?.scrollIntoView({
        block: 'start',
        behavior: 'auto',
      });
    };

    const timeoutIds = SETTINGS_HASH_SCROLL_RETRY_DELAYS.map((delay) => window.setTimeout(scrollToSection, delay));

    return () => {
      timeoutIds.forEach((timeoutId) => {
        clearTimeout(timeoutId);
      });
    };
  }, [hash]);
};
