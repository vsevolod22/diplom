/**
 * Парсит русскую дату формата "31 окт. 2025 г., 09:00" и форматирует в "Окт 31, 2025 09:00"
 * @param russianDateString - дата в русском формате
 * @returns отформатированная строка или исходная при ошибке
 *
 * @example
 * parseRussianDate('31 окт. 2025 г., 09:00') // 'Окт 31, 2025 09:00'
 * parseRussianDate('01 нояб. 2025 г., 01:00') // 'Ноя 01, 2025 01:00'
 */
export const parseRussianDate = (russianDateString: string): string => {
  if (!russianDateString) return '—';

  try {
    // Маппинг русских месяцев (поддерживает 3-4 буквы)
    const monthsMap: Record<string, string> = {
      янв: 'Янв',
      фев: 'Фев',
      февр: 'Фев',
      мар: 'Мар',
      март: 'Мар',
      апр: 'Апр',
      май: 'Май',
      июн: 'Июн',
      июня: 'Июн',
      июл: 'Июл',
      июля: 'Июл',
      авг: 'Авг',
      сен: 'Сен',
      сент: 'Сен',
      окт: 'Окт',
      ноя: 'Ноя',
      нояб: 'Ноя',
      дек: 'Дек',
    };
    const as = 10;
    // Регулярка для парсинга формата "31 окт. 2025 г., 09:00" или "01 нояб. 2025 г., 01:00"
    // Поддерживает 3-4 буквы для месяца
    const regex = /(\d{1,2})\s+([а-я]{3,4})\.\s+(\d{4})\s+г\.,\s+(\d{2}):(\d{2})/i;
    const match = russianDateString.match(regex);

    if (!match) {
      return russianDateString;
    }

    const [, day, monthRu, year, hours, minutes] = match;
    const monthKey = monthRu.toLowerCase();
    const month = monthsMap[monthKey] || monthRu;

    return `${month} ${day}, ${year} ${hours}:${minutes}`;
  } catch {
    return russianDateString;
  }
};
