import { describe, expect, it } from 'vitest';
import { parseRussianDate } from './parseRussianDate';

describe('parseRussianDate', () => {
  describe('успешный парсинг', () => {
    it('парсит дату с 3-буквенным месяцем', () => {
      expect(parseRussianDate('31 окт. 2025 г., 09:00')).toBe('Окт 31, 2025 09:00');
      expect(parseRussianDate('15 янв. 2024 г., 12:30')).toBe('Янв 15, 2024 12:30');
      expect(parseRussianDate('05 мар. 2025 г., 08:45')).toBe('Мар 05, 2025 08:45');
    });

    it('парсит дату с 4-буквенным месяцем', () => {
      expect(parseRussianDate('01 нояб. 2025 г., 01:00')).toBe('Ноя 01, 2025 01:00');
      expect(parseRussianDate('15 февр. 2024 г., 12:30')).toBe('Фев 15, 2024 12:30');
      expect(parseRussianDate('20 март. 2025 г., 14:20')).toBe('Мар 20, 2025 14:20');
      expect(parseRussianDate('10 июня. 2025 г., 16:00')).toBe('Июн 10, 2025 16:00');
      expect(parseRussianDate('25 июля. 2025 г., 18:30')).toBe('Июл 25, 2025 18:30');
      expect(parseRussianDate('08 сент. 2025 г., 10:15')).toBe('Сен 08, 2025 10:15');
    });

    it('парсит даты с однозначными числами', () => {
      expect(parseRussianDate('1 янв. 2025 г., 00:00')).toBe('Янв 1, 2025 00:00');
      expect(parseRussianDate('9 дек. 2024 г., 23:59')).toBe('Дек 9, 2024 23:59');
    });

    it('парсит даты со всеми месяцами', () => {
      expect(parseRussianDate('15 янв. 2025 г., 12:00')).toBe('Янв 15, 2025 12:00');
      expect(parseRussianDate('15 фев. 2025 г., 12:00')).toBe('Фев 15, 2025 12:00');
      expect(parseRussianDate('15 мар. 2025 г., 12:00')).toBe('Мар 15, 2025 12:00');
      expect(parseRussianDate('15 апр. 2025 г., 12:00')).toBe('Апр 15, 2025 12:00');
      expect(parseRussianDate('15 май. 2025 г., 12:00')).toBe('Май 15, 2025 12:00');
      expect(parseRussianDate('15 июн. 2025 г., 12:00')).toBe('Июн 15, 2025 12:00');
      expect(parseRussianDate('15 июл. 2025 г., 12:00')).toBe('Июл 15, 2025 12:00');
      expect(parseRussianDate('15 авг. 2025 г., 12:00')).toBe('Авг 15, 2025 12:00');
      expect(parseRussianDate('15 сен. 2025 г., 12:00')).toBe('Сен 15, 2025 12:00');
      expect(parseRussianDate('15 окт. 2025 г., 12:00')).toBe('Окт 15, 2025 12:00');
      expect(parseRussianDate('15 ноя. 2025 г., 12:00')).toBe('Ноя 15, 2025 12:00');
      expect(parseRussianDate('15 дек. 2025 г., 12:00')).toBe('Дек 15, 2025 12:00');
    });

    it('работает с разными регистрами', () => {
      expect(parseRussianDate('31 ОКТ. 2025 г., 09:00')).toBe('Окт 31, 2025 09:00');
      expect(parseRussianDate('01 НОЯБ. 2025 г., 01:00')).toBe('Ноя 01, 2025 01:00');
    });
  });

  describe('edge cases', () => {
    it('возвращает "—" для пустой строки', () => {
      expect(parseRussianDate('')).toBe('—');
    });

    it('возвращает исходную строку для неподдерживаемого формата', () => {
      expect(parseRussianDate('2025-10-31')).toBe('2025-10-31');
      expect(parseRussianDate('31/10/2025')).toBe('31/10/2025');
      expect(parseRussianDate('Invalid date')).toBe('Invalid date');
    });

    it('возвращает исходную строку для неполной даты', () => {
      expect(parseRussianDate('31 окт. 2025')).toBe('31 окт. 2025');
      expect(parseRussianDate('окт. 2025 г., 09:00')).toBe('окт. 2025 г., 09:00');
    });

    it('возвращает исходную строку для неизвестного месяца', () => {
      const result = parseRussianDate('31 ххх. 2025 г., 09:00');
      expect(result).toContain('ххх');
    });
  });

  describe('граничные значения', () => {
    it('парсит начало года', () => {
      expect(parseRussianDate('01 янв. 2025 г., 00:00')).toBe('Янв 01, 2025 00:00');
    });

    it('парсит конец года', () => {
      expect(parseRussianDate('31 дек. 2025 г., 23:59')).toBe('Дек 31, 2025 23:59');
    });

    it('парсит високосный год', () => {
      expect(parseRussianDate('29 фев. 2024 г., 12:00')).toBe('Фев 29, 2024 12:00');
    });
  });
});
