import { describe, expect, it } from 'vitest';
import { sanitizeAvatar } from './sanitizeAvatar';

describe('sanitizeAvatar', () => {
  it.each([null, undefined, 0, 42, true, false, {}, [], new Date()])(
    'возвращает null для нестрокового значения %p',
    (value) => {
      expect(sanitizeAvatar(value)).toBeNull();
    },
  );

  it.each(['', '   ', 'null', ' NULL ', 'undefined', ' Undefined '])(
    'возвращает null для пустого или служебного строкового значения %p',
    (value) => {
      expect(sanitizeAvatar(value)).toBeNull();
    },
  );

  it.each([
    '/None',
    ' /None ',
    'https://cdn.test/users/None/avatar.png',
    'https://cdn.test/users/none/avatar.png',
  ])('возвращает null для значений с /None %p', (value) => {
    expect(sanitizeAvatar(value)).toBeNull();
  });

  it('обрезает пробелы вокруг валидного значения', () => {
    expect(sanitizeAvatar('  https://cdn.test/avatar.png  ')).toBe('https://cdn.test/avatar.png');
  });

  it('исправляет битый https-префикс', () => {
    expect(sanitizeAvatar(' https:/cdn.test/avatar.png ')).toBe('https://cdn.test/avatar.png');
  });

  it('не меняет уже валидный https url', () => {
    expect(sanitizeAvatar('https://cdn.test/avatar.png')).toBe('https://cdn.test/avatar.png');
  });

  it('сохраняет непустую не-url строку после trim', () => {
    expect(sanitizeAvatar(' avatar-id ')).toBe('avatar-id');
  });
});
