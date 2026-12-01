import { describe, expect, test } from '@jest/globals';
import { z } from 'zod';
import {
  authPasswordConfirmationSchema,
  authPasswordSchema,
  withPasswordConfirmation,
} from '@/features/auth/model/form/password-field.schema';

describe('password-field.schema (TASK-070)', () => {
  test('authPasswordSchema validates the same password policy for auth forms', () => {
    expect(authPasswordSchema.safeParse('StrongPass1!').success).toBe(true);
    expect(authPasswordSchema.safeParse('short1!A').success).toBe(true);

    expect(authPasswordSchema.safeParse('short1!').success).toBe(false);
    expect(authPasswordSchema.safeParse('NoDigits!').success).toBe(false);
    expect(authPasswordSchema.safeParse('nouppercase1!').success).toBe(false);
    expect(authPasswordSchema.safeParse('NOLOWERCASE1!').success).toBe(false);
    expect(authPasswordSchema.safeParse('NoSpecial123').success).toBe(false);
  });

  test('authPasswordConfirmationSchema requires non-empty confirmation field', () => {
    expect(authPasswordConfirmationSchema.safeParse('repeat').success).toBe(true);
    expect(authPasswordConfirmationSchema.safeParse('').success).toBe(false);
  });

  test('withPasswordConfirmation keeps mismatch validation on provided fields', () => {
    const schema = withPasswordConfirmation(
      {
        password: authPasswordSchema,
        confirmPassword: authPasswordConfirmationSchema,
        email: z.string().email(),
      },
      'password',
      'confirmPassword',
    );

    const invalid = schema.safeParse({
      email: 'user@example.com',
      password: 'StrongPass1!',
      confirmPassword: 'AnotherPass1!',
    });

    expect(invalid.success).toBe(false);
    if (invalid.success) {
      return;
    }

    expect(invalid.error.issues[0]?.path).toEqual(['confirmPassword']);
  });
});
