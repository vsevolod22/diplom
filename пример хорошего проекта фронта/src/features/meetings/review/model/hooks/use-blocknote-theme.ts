import { useEffect, useState } from 'react';

import { useTheme } from '@/shared/hooks';

/**
 * Определяет тему BlockNote (light/dark) на основе текущей темы приложения или системных настроек.
 * Не принимает параметров, использует тему из useTheme и системный media-query.
 * Возвращает строку 'light' или 'dark' для настройки редактора.
 */
export const useBlockNoteTheme = () => {
  const { theme } = useTheme();
  // Хранит рассчитанную тему редактора.
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

  // Обновляет тему при смене настройки приложения или системной схемы.
  useEffect(() => {
    if (theme === 'light' || theme === 'dark') {
      setResolvedTheme(theme);
      return;
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => setResolvedTheme(media.matches ? 'dark' : 'light');
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  return resolvedTheme;
};
