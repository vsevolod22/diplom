import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, Language } from '@/shared/constants/language';

const LANGUAGE_STORAGE_KEY = 'language';
const LEGACY_LANGUAGE_STORAGE_KEY = 'ru';

const normalizeLanguage = (value?: string | null): Language | null => {
  if (!value) {
    return null;
  }
  const normalized = value.toLowerCase();
  if (LANGUAGES.includes(normalized as Language)) {
    return normalized as Language;
  }
  return null;
};

const readStoredLanguage = () => {
  const stored =
    localStorage.getItem(LANGUAGE_STORAGE_KEY) ?? localStorage.getItem(LEGACY_LANGUAGE_STORAGE_KEY);
  return normalizeLanguage(stored);
};

/**
 * Синхронизирует активный язык интерфейса между i18n и localStorage.
 * Возвращает текущий язык, функцию смены языка и переводчик `t`.
 */
export const useLanguage = () => {
  const { i18n, t } = useTranslation();
  const resolvedLanguage = normalizeLanguage(i18n.language) ?? readStoredLanguage() ?? 'ru';

  // Подтягивает сохраненный язык при инициализации и подписывается на его изменения.
  useEffect(() => {
    const storedLanguage = readStoredLanguage();
    const currentLanguage = normalizeLanguage(i18n.language);
    const nextLanguage = storedLanguage ?? currentLanguage ?? 'ru';

    if (storedLanguage && storedLanguage !== currentLanguage) {
      i18n.changeLanguage(storedLanguage);
    } else if (!currentLanguage && nextLanguage) {
      i18n.changeLanguage(nextLanguage);
    }

    const handleLanguageChanged = (lng: string) => {
      const normalized = normalizeLanguage(lng);
      if (normalized) {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
      }
    };

    handleLanguageChanged(nextLanguage);

    i18n.on('languageChanged', handleLanguageChanged);
    return () => {
      i18n.off('languageChanged', handleLanguageChanged);
    };
  }, [i18n]);

  // Меняет язык только при реальном отличии от текущего значения.
  const changeLanguage = useCallback(
    (newLanguage: Language) => {
      if (normalizeLanguage(i18n.language) === newLanguage) {
        return;
      }
      i18n.changeLanguage(newLanguage);
      localStorage.setItem(LANGUAGE_STORAGE_KEY, newLanguage);
    },
    [i18n],
  );

  return {
    language: resolvedLanguage,
    changeLanguage,
    t,
  };
};
