import { describe, expect, test } from '@jest/globals';
import { AUTH_ROUTES } from '@/features/auth/model/routes/auth-routes';

describe('AUTH_ROUTES (TASK-070)', () => {
  test('keeps stable auth route map used by auth forms', () => {
    expect(AUTH_ROUTES).toEqual({
      home: '/',
      login: '/auth/login',
      register: '/auth/register',
      forgotPassword: '/auth/forgot-password',
      verifyCode: '/auth/verify-code',
      resetPassword: '/auth/reset-password',
    });
  });
});
