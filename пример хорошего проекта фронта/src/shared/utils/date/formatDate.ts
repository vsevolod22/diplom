export const basicFormatDate = (iso?: string | null, locale = 'ru-RU') => {
  if (!iso) {
    return '';
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }

  return d.toLocaleString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

/**
 * Форматирует дату в формат DD.MM.YY
 * @param dateString - строка даты или undefined
 * @returns отформатированная строка даты или '—'
 *
 * @example
 * formatDate('2024-10-29') // '29.10.24'
 * formatDate(undefined) // '—'
 */
export const formatDate = (dateString?: string): string => {
  if (!dateString) return '—';

  try {
    const date = new Date(dateString);

    // Проверяем валидность даты
    if (isNaN(date.getTime())) {
      return '—';
    }

    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear().toString().slice(-2);

    return `${day}.${month}.${year}`;
  } catch {
    return '—';
  }
};

/**
 * Форматирует дату в полный формат DD.MM.YYYY
 * @param dateString - строка даты или undefined
 * @returns отформатированная строка даты или '—'
 *
 * @example
 * formatDateFull('2024-10-29') // '29.10.2024'
 */
export const formatDateFull = (dateString?: string): string => {
  if (!dateString) return '—';

  try {
    const date = new Date(dateString);

    // Проверяем валидность даты
    if (isNaN(date.getTime())) {
      return '—';
    }

    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();

    return `${day}.${month}.${year}`;
  } catch {
    return '—';
  }
};

/**
 * Форматирует дату в относительный формат (например, "Сегодня", "Вчера", "2 дня назад")
 * @param dateString - строка даты
 * @returns отформатированная строка
 */
export const formatDateRelative = (dateString: string): string => {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return i18n.t('global:date.today', { defaultValue: 'Сегодня' });
    } else if (diffDays === 1) {
      return i18n.t('global:date.yesterday', { defaultValue: 'Вчера' });
    } else if (diffDays < 7) {
      return i18n.t('global:date.days_ago', {
        count: diffDays,
        defaultValue: `${diffDays} дня назад`,
      });
    } else {
      return formatDate(dateString);
    }
  } catch {
    return formatDate(dateString);
  }
};
import i18n from '@/shared/config/i18n/i18n';
