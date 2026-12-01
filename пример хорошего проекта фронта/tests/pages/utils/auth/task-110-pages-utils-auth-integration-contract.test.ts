import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../../');
const authAdaptersDir = path.resolve(repoRoot, 'src/pages/utils/auth/model/adapters');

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

const authRoutePaths = [
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/verify-code',
  '/auth/reset-password',
];

describe('TASK-110 pages/utils/auth integration contracts', () => {
  it('router provider keeps stable auth route bindings for all utility pages', () => {
    const routerProvider = readSource('src/app/providers/Router/RouterProvider.tsx');

    expect(routerProvider.source).toContain("path: 'auth'");
    expect(routerProvider.source).toContain('element: <AuthRoute />');
    expect(routerProvider.source).toContain("path: 'login'");
    expect(routerProvider.source).toContain("path: 'register'");
    expect(routerProvider.source).toContain("path: 'forgot-password'");
    expect(routerProvider.source).toContain("path: 'verify-code'");
    expect(routerProvider.source).toContain("path: 'reset-password'");
    expect(routerProvider.source).toContain('index: true,');
    expect(routerProvider.source).toContain('element: <LoginPage />');
    expect(routerProvider.source).toContain('element: <ProtectedRoute />');
  });

  it('pages utils index keeps stable lazy auth entrypoints used by router imports', () => {
    const pagesUtilsIndex = readSource('src/pages/utils/index.ts');

    expect(pagesUtilsIndex.source).toContain("export const LoginPage = lazy(() => import('./auth/login/LoginPage'));");
    expect(pagesUtilsIndex.source).toContain("export const RegisterPage = lazy(() => import('./auth/register/RegisterPage'));");
    expect(pagesUtilsIndex.source).toContain(
      "export const ForgotPasswordPage = lazy(() => import('./auth/forgot-password/ForgotPasswordPage'));",
    );
    expect(pagesUtilsIndex.source).toContain(
      "export const VerifyCodePage = lazy(() => import('./auth/verify-code/VerifyCodePage'));",
    );
    expect(pagesUtilsIndex.source).toContain(
      "export const ResetPasswordPage = lazy(() => import('./auth/reset-password/ResetPasswordPage'));",
    );

    authRoutePaths.forEach((routePath) => {
      expect(routePath.startsWith('/auth/')).toBe(true);
    });
  });

  it('utility auth pages keep direct feature public API and createAuthPage composition contract', () => {
    authPagePaths.forEach((pagePath) => {
      const pageSource = readSource(pagePath);

      expect(pageSource.source).toContain("from '@/features/auth';");
      expect(pageSource.source).toContain("from '@/pages/utils/auth/model/modules/create-auth-page';");
      expect(pageSource.source).toContain('createAuthPage(');
    });
  });

  it('feature auth public API, createAuthPage module and container remain centralized', () => {
    const featureAuth = readSource('src/features/auth/index.ts');
    const createAuthPage = readSource('src/pages/utils/auth/model/modules/create-auth-page.ts');
    const authPageContainer = readSource('src/pages/utils/auth/ui/AuthPageContainer.ts');

    expect(featureAuth.source).toContain("export { LoginForm } from './modules/login';");
    expect(featureAuth.source).toContain("export { RegisterForm } from './modules/register';");
    expect(featureAuth.source).toContain("export { ForgotPasswordForm } from './modules/reset-password/ForgotPasswordForm';");
    expect(featureAuth.source).toContain("export { ResetPasswordForm } from './modules/reset-password';");
    expect(featureAuth.source).toContain("export { VerifyCodeForm } from './modules/reset-password/VerifyCodeForm';");

    expect(createAuthPage.source).toContain("from '@/pages/utils/auth/ui/AuthPageContainer';");
    expect(createAuthPage.source).toContain('const AuthPage = () => {');
    expect(createAuthPage.source).toContain('createElement(AuthPageContainer, null, createElement(FormComponent));');
    expect(createAuthPage.source).toContain('AuthPage.displayName =');

    expect(authPageContainer.source).toContain('flex min-h-screen w-full items-center justify-center bg-background sm:p-4');
    expect(fs.existsSync(authAdaptersDir) ? fs.readdirSync(authAdaptersDir).length : 0).toBe(0);
    authPagePaths.forEach((pagePath) => {
      const pageSource = readSource(pagePath);
      expect(pageSource.source).not.toContain('flex min-h-screen w-full items-center justify-center bg-background sm:p-4');
    });
  });
});
