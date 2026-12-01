export const AUTH_ROUTES = {
  home: '/',
  login: '/auth/login',
  register: '/auth/register',
  forgotPassword: '/auth/forgot-password',
  verifyCode: '/auth/verify-code',
  resetPassword: '/auth/reset-password',
} as const;

export type AuthRoutePath = (typeof AUTH_ROUTES)[keyof typeof AUTH_ROUTES];
