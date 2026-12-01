import { describe, it, expect } from 'vitest';
import { formatDate, formatDateFull, formatDateRelative } from './formatDate';

describe('formatDate', () => {
  it('форматирует дату в DD.MM.YY', () => {
    expect(formatDate('2024-10-29')).toBe('29.10.24');
    expect(formatDate('2025-01-01')).toBe('01.01.25');
  });

  it('возвращает "—" для undefined', () => {
    expect(formatDate(undefined)).toBe('—');
  });

  it('возвращает "—" для невалидной даты', () => {
    expect(formatDate('invalid-date')).toBe('—');
  });
});

describe('formatDateFull', () => {
  it('форматирует дату в DD.MM.YYYY', () => {
    expect(formatDateFull('2024-10-29')).toBe('29.10.2024');
    expect(formatDateFull('2025-01-01')).toBe('01.01.2025');
  });

  it('возвращает "—" для undefined', () => {
    expect(formatDateFull(undefined)).toBe('—');
  });

  it('возвращает "—" для невалидной даты', () => {
    expect(formatDateFull('invalid-date')).toBe('—');
  });
});

describe('formatDateRelative', () => {
  it('возвращает "Сегодня" для сегодняшней даты', () => {
    const today = new Date().toISOString();
    expect(formatDateRelative(today)).toBe('Сегодня');
  });

  it('возвращает форматированную дату для старых дат', () => {
    const oldDate = '2024-01-01';
    const result = formatDateRelative(oldDate);
    expect(result).toMatch(/\d{2}\.\d{2}\.\d{2}/);
  });
});
