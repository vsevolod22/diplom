import { differenceInMinutes, differenceInHours, isYesterday, isThisYear, format } from 'date-fns';
import { ru, enUS } from 'date-fns/locale';

// Типы для языков
type Language = 'ru' | 'en' | string;

export function formatNotificationDate(dateInput: string | Date | number, lang: Language = 'ru'): string {
  const date = new Date(dateInput);
  const now = new Date();

  // Выбираем локаль для форматирования дат (27 янв)
  const dateFnsLocale = lang === 'ru' ? ru : enUS;

  // 1. Считаем разницу
  const diffMinutes = differenceInMinutes(now, date);
  const diffHours = differenceInHours(now, date);

  // Конфигурация текстов (Compact style)
  const config = {
    ru: {
      now: 'Только что',
      min: 'мин.', // с точкой
      hour: 'ч.', // с точкой
      yesterday: 'Вчера',
    },
    en: {
      now: 'Just now',
      min: 'm', // Twitter style (без точки, максимально коротко)
      hour: 'h',
      yesterday: 'Yesterday',
    },
  };

  const t = config[lang === 'ru' ? 'ru' : 'en'];

  // 2. Логика условий (от меньшего к большему)

  // Кейс: Меньше 1 минуты
  if (diffMinutes < 1) {
    return t.now;
  }

  // Кейс: Меньше 1 часа (1-59 мин)
  if (diffMinutes < 60) {
    return `${diffMinutes} ${t.min}`;
  }

  // Кейс: Меньше 24 часов (1-23 ч)
  if (diffHours < 24) {
    return `${diffHours} ${t.hour}`;
  }

  // Кейс: Вчера
  if (isYesterday(date)) {
    return t.yesterday;
  }

  // Кейс: Текущий год (27 янв)
  if (isThisYear(date)) {
    return format(date, 'd MMM', { locale: dateFnsLocale });
  }

  // Кейс: Другой год (27 янв 2024)
  return format(date, 'd MMM yyyy', { locale: dateFnsLocale });
}
