import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../');
const authPagesRoot = path.resolve(repoRoot, 'src/pages/utils/auth');
const authAdaptersDir = path.resolve(authPagesRoot, 'model/adapters');

const collectSourceFiles = (dirPath: string): string[] => {
  if (!fs.existsSync(dirPath)) {
    return [];
  }

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(fullPath);
    }
  }

  return files;
};

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-108 auth pages boundary contracts', () => {
  it('pages/utils/auth does not import auth feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/auth\//;
    const files = collectSourceFiles(authPagesRoot);

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('removes the local auth shim source under pages/utils/auth', () => {
    expect(collectSourceFiles(authAdaptersDir)).toEqual([]);
  });

  it('auth utility pages consume feature forms through the root public API', () => {
    const loginPageSource = readSource('src/pages/utils/auth/login/LoginPage.tsx');
    const registerPageSource = readSource('src/pages/utils/auth/register/RegisterPage.tsx');
    const forgotPasswordPageSource = readSource('src/pages/utils/auth/forgot-password/ForgotPasswordPage.tsx');
    const verifyCodePageSource = readSource('src/pages/utils/auth/verify-code/VerifyCodePage.tsx');
    const resetPasswordPageSource = readSource('src/pages/utils/auth/reset-password/ResetPasswordPage.tsx');

    expect(loginPageSource).toContain("from '@/features/auth';");
    expect(registerPageSource).toContain("from '@/features/auth';");
    expect(forgotPasswordPageSource).toContain("from '@/features/auth';");
    expect(verifyCodePageSource).toContain("from '@/features/auth';");
    expect(resetPasswordPageSource).toContain("from '@/features/auth';");
  });
});
