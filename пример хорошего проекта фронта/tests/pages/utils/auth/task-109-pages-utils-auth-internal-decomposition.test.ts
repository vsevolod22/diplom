import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../');

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

const authPages = [
  'src/pages/utils/auth/login/LoginPage.tsx',
  'src/pages/utils/auth/register/RegisterPage.tsx',
  'src/pages/utils/auth/forgot-password/ForgotPasswordPage.tsx',
  'src/pages/utils/auth/verify-code/VerifyCodePage.tsx',
  'src/pages/utils/auth/reset-password/ResetPasswordPage.tsx',
];

const authPageContainerPath = 'src/pages/utils/auth/ui/AuthPageContainer.ts';
const createAuthPagePath = 'src/pages/utils/auth/model/modules/create-auth-page.ts';
const authPageContainerClass = 'flex min-h-screen w-full items-center justify-center bg-background sm:p-4';

describe('TASK-109 pages/utils/auth internal decomposition contracts', () => {
  it('utility auth pages are composed via shared createAuthPage module and feature public API forms', () => {
    for (const pagePath of authPages) {
      const source = readSource(pagePath);

      expect(source).toContain("from '@/pages/utils/auth/model/modules/create-auth-page';");
      expect(source).toContain('createAuthPage(');
      expect(source).toContain("from '@/features/auth';");
    }
  });

  it('duplicated auth page container layout is centralized in shared ui module', () => {
    const pageSources = authPages.map(readSource);
    const containerSource = readSource(authPageContainerPath);

    expect(containerSource).toContain(authPageContainerClass);
    expect(pageSources.some((source) => source.includes(authPageContainerClass))).toBe(false);
  });

  it('createAuthPage module wires pages through AuthPageContainer', () => {
    const createAuthPageSource = readSource(createAuthPagePath);

    expect(createAuthPageSource).toContain("from '@/pages/utils/auth/ui/AuthPageContainer';");
    expect(createAuthPageSource).toContain('createElement(AuthPageContainer');
    expect(createAuthPageSource).toContain('AuthPage.displayName =');
  });
});
