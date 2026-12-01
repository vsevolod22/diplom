import { lazy } from 'react';

// @index(['./**/*Page.tsx'], (f, _) => `export const ${_.pascalCase(f.name)} = lazy(() => import('${f.path}'));`)
export const ErrorPage = lazy(() => import('./error/ErrorPage'));
export const NotFoundPage = lazy(() => import('./not-found/NotFoundPage'));
export const LoginPage = lazy(() => import('./auth/login/LoginPage'));
export const RegisterPage = lazy(() => import('./auth/register/RegisterPage'));
export const ForgotPasswordPage = lazy(() => import('./auth/forgot-password/ForgotPasswordPage'));
export const VerifyCodePage = lazy(() => import('./auth/verify-code/VerifyCodePage'));
export const ResetPasswordPage = lazy(() => import('./auth/reset-password/ResetPasswordPage'));
// @endindex
