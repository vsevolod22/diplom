export const ADMIN_AUTH_ROUTES = {
  home: '/admin',
  login: '/admin/auth/login',
  register: '/admin/auth/register',
  forgotPassword: '/admin/auth/forgot-password',
  verifyCode: '/admin/auth/verify-code',
  resetPassword: '/admin/auth/reset-password',
} as const;

export type AdminAuthRoutePath = (typeof ADMIN_AUTH_ROUTES)[keyof typeof ADMIN_AUTH_ROUTES];
