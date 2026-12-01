import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const authFormsAdapterPath = path.resolve(repoRoot, 'src/features/auth/model/adapters/auth-page-forms.adapter.ts');
const authFormsPortPath = path.resolve(repoRoot, 'src/features/auth/model/ports/auth-page-forms.port.ts');
const authPagesAdaptersDir = path.resolve(repoRoot, 'src/pages/utils/auth/model/adapters');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const authPagePaths = [
  'src/pages/utils/auth/login/LoginPage.tsx',
  'src/pages/utils/auth/register/RegisterPage.tsx',
  'src/pages/utils/auth/forgot-password/ForgotPasswordPage.tsx',
  'src/pages/utils/auth/verify-code/VerifyCodePage.tsx',
  'src/pages/utils/auth/reset-password/ResetPasswordPage.tsx',
];

describe('TASK-152 auth component integration contracts', () => {
  it('keeps auth route subtree wired to pages/utils auth entries', () => {
    const routerProvider = readSource('src/app/providers/Router/RouterProvider.tsx');

    expect(routerProvider.source).toContain("path: 'auth'");
    expect(routerProvider.source).toContain('element: <AuthRoute />');
    expect(routerProvider.source).toContain("path: 'login'");
    expect(routerProvider.source).toContain("path: 'register'");
    expect(routerProvider.source).toContain("path: 'forgot-password'");
    expect(routerProvider.source).toContain("path: 'verify-code'");
    expect(routerProvider.source).toContain("path: 'reset-password'");
    expect(routerProvider.source).toContain('element: <LoginPage />');
    expect(routerProvider.source).toContain('element: <RegisterPage />');
    expect(routerProvider.source).toContain('element: <ForgotPasswordPage />');
    expect(routerProvider.source).toContain('element: <VerifyCodePage />');
    expect(routerProvider.source).toContain('element: <ResetPasswordPage />');
    expect(routerProvider.source).toContain('index: true,');
  });

  it('keeps pages/utils/auth integration through feature public API and shared createAuthPage composition', () => {
    const featureAuthIndex = readSource('src/features/auth/index.ts');
    const createAuthPage = readSource('src/pages/utils/auth/model/modules/create-auth-page.ts');

    expect(featureAuthIndex.source).toContain("export { LoginForm } from './modules/login';");
    expect(featureAuthIndex.source).toContain("export { RegisterForm } from './modules/register';");
    expect(featureAuthIndex.source).toContain("export { ForgotPasswordForm } from './modules/reset-password/ForgotPasswordForm';");
    expect(featureAuthIndex.source).toContain("export { ResetPasswordForm } from './modules/reset-password';");
    expect(featureAuthIndex.source).toContain("export { VerifyCodeForm } from './modules/reset-password/VerifyCodeForm';");

    expect(createAuthPage.source).toContain("from '@/pages/utils/auth/ui/AuthPageContainer';");
    expect(createAuthPage.source).toContain('export const createAuthPage = (FormComponent: ComponentType) => {');
    expect(createAuthPage.source).toContain('createElement(AuthPageContainer, null, createElement(FormComponent));');

    authPagePaths.forEach((pagePath) => {
      const pageSource = readSource(pagePath);

      expect(pageSource.source).toContain("from '@/features/auth';");
      expect(pageSource.source).toContain("from '@/pages/utils/auth/model/modules/create-auth-page';");
      expect(pageSource.source).toContain('createAuthPage(');
    });

    expect(fs.existsSync(authPagesAdaptersDir) ? fs.readdirSync(authPagesAdaptersDir).length : 0).toBe(0);
  });

  it('keeps auth form navigation, payload helpers and recovery chain contracts after S1+S2', () => {
    const loginForm = readSource('src/features/auth/modules/login/LoginForm.tsx');
    const registerForm = readSource('src/features/auth/modules/register/RegisterForm.tsx');
    const forgotPasswordForm = readSource('src/features/auth/modules/reset-password/ForgotPasswordForm.tsx');
    const verifyCodeForm = readSource('src/features/auth/modules/reset-password/VerifyCodeForm.tsx');
    const resetPasswordForm = readSource('src/features/auth/modules/reset-password/ResetPasswordForm.tsx');

    expect(loginForm.source).toContain("from '../../model/modules/auth-form';");
    expect(loginForm.source).toContain('createAuthRouteHandler(navigate, \'forgotPassword\')');
    expect(loginForm.source).toContain('createAuthRouteHandler(navigate, \'register\')');
    expect(loginForm.source).toContain('navigateToAuthRoute(navigate, \'home\', { replace: true })');
    expect(loginForm.source).toContain('translateAuthError(t, message)');
    expect(loginForm.source).not.toContain('navigate("/auth');

    expect(registerForm.source).toContain("from '../../model/modules/auth-form';");
    expect(registerForm.source).toContain('buildRegisterSubmitPayload(data)');
    expect(registerForm.source).toContain('createAuthRouteHandler(navigate, \'login\')');
    expect(registerForm.source).toContain('shouldShowPasswordValidator(passwordFocused, password)');
    expect(registerForm.source).not.toContain('navigate("/auth');

    expect(forgotPasswordForm.source).toContain("from '../../model/modules/auth-form';");
    expect(forgotPasswordForm.source).toContain('setEmail(email);');
    expect(forgotPasswordForm.source).toContain('navigateToAuthRoute(navigate, \'verifyCode\')');
    expect(forgotPasswordForm.source).toContain('createAuthRouteHandler(navigate, \'login\')');
    expect(forgotPasswordForm.source).toContain('createAuthRouteHandler(navigate, \'register\')');

    expect(verifyCodeForm.source).toContain("from '../../model/modules/auth-form';");
    expect(verifyCodeForm.source).toContain('buildVerifyRecoveryCodePayload({ email, code, canSubmitCode })');
    expect(verifyCodeForm.source).toContain('setToken(token);');
    expect(verifyCodeForm.source).toContain('navigateToAuthRoute(navigate, \'resetPassword\')');
    expect(verifyCodeForm.source).toContain('navigateToAuthRoute(navigate, \'forgotPassword\')');
    expect(verifyCodeForm.source).not.toContain('navigate("/auth');

    expect(resetPasswordForm.source).toContain("from '../../model/modules/auth-form';");
    expect(resetPasswordForm.source).toContain('buildResetPasswordSubmitPayload({');
    expect(resetPasswordForm.source).toContain('clearData();');
    expect(resetPasswordForm.source).toContain('navigateToAuthRoute(navigate, \'login\')');
    expect(resetPasswordForm.source).toContain('createAuthRouteHandler(navigate, \'verifyCode\')');
    expect(resetPasswordForm.source).not.toContain('navigate("/auth');
  });

  it('keeps centralized auth route and auth-form helper module contracts used by forms/pages', () => {
    const authRoutes = readSource('src/features/auth/model/routes/auth-routes.ts');
    const authFormIndex = readSource('src/features/auth/model/modules/auth-form/index.ts');
    const authFormNavigation = readSource('src/features/auth/model/modules/auth-form/auth-form-navigation.ts');
    const authFormSubmit = readSource('src/features/auth/model/modules/auth-form/auth-form-submit.ts');
    const passwordValidatorState = readSource(
      'src/features/auth/model/modules/auth-form/password-validator-state.ts',
    );

    expect(authRoutes.source).toContain("home: '/'");
    expect(authRoutes.source).toContain("login: '/auth/login'");
    expect(authRoutes.source).toContain("register: '/auth/register'");
    expect(authRoutes.source).toContain("forgotPassword: '/auth/forgot-password'");
    expect(authRoutes.source).toContain("verifyCode: '/auth/verify-code'");
    expect(authRoutes.source).toContain("resetPassword: '/auth/reset-password'");

    expect(authFormNavigation.source).toContain('export const navigateToAuthRoute =');
    expect(authFormNavigation.source).toContain('navigate(AUTH_ROUTES[route], options);');
    expect(authFormNavigation.source).toContain('export const createAuthRouteHandler =');

    expect(authFormSubmit.source).toContain('export const buildRegisterSubmitPayload =');
    expect(authFormSubmit.source).toContain('export const buildVerifyRecoveryCodePayload =');
    expect(authFormSubmit.source).toContain('export const buildResetPasswordSubmitPayload =');

    expect(passwordValidatorState.source).toContain('export const shouldShowPasswordValidator =');
    expect(authFormIndex.source).toContain("export { createAuthRouteHandler, navigateToAuthRoute } from './auth-form-navigation';");
    expect(authFormIndex.source).toContain("} from './auth-form-submit';");
    expect(authFormIndex.source).toContain("export { shouldShowPasswordValidator } from './password-validator-state';");
    expect(fs.existsSync(authFormsAdapterPath)).toBe(false);
    expect(fs.existsSync(authFormsPortPath)).toBe(false);
  });
});
