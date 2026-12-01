import { describe, expect, test } from '@jest/globals';
import { translateAuthError } from '@/features/auth/model/utils/translate-auth-error';

describe('translateAuthError (TASK-070)', () => {
  test('returns undefined when no message provided', () => {
    const t = jest.fn((value: string) => `translated:${value}`);

    expect(translateAuthError(t, undefined)).toBeUndefined();
    expect(t).not.toHaveBeenCalled();
  });

  test('uses translation callback for auth form errors', () => {
    const t = jest.fn((value: string) => `translated:${value}`);

    expect(translateAuthError(t, 'validation.required')).toBe('translated:validation.required');
    expect(t).toHaveBeenCalledWith('validation.required');
  });

  test('falls back to original message when translator returns non-string value', () => {
    const t = jest.fn(() => ({ key: 'value' }));

    expect(translateAuthError(t, 'validation.required')).toBe('validation.required');
  });
});
