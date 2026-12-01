import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../../');
const authForms = [
  'src/features/auth/modules/login/LoginForm.tsx',
  'src/features/auth/modules/register/RegisterForm.tsx',
  'src/features/auth/modules/reset-password/ForgotPasswordForm.tsx',
  'src/features/auth/modules/reset-password/ResetPasswordForm.tsx',
  'src/features/auth/modules/reset-password/VerifyCodeForm.tsx',
];

describe('TASK-070 auth internal decomposition contracts', () => {
  test('auth forms use centralized AUTH_ROUTES instead of local hardcoded routes', () => {
    const violations = authForms.flatMap((relativePath) => {
      const source = fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');
      const hasRouteLiteral = /['"]\/auth\/[^'"]+['"]/.test(source);
      const hasAuthRoutesImport = source.includes("import { AUTH_ROUTES } from '../../model/routes/auth-routes';");

      if (!hasRouteLiteral && hasAuthRoutesImport) {
        return [];
      }

      return [relativePath];
    });

    expect(violations).toEqual([]);
  });

  test('auth forms use shared translateAuthError helper', () => {
    const targetForms = [
      'src/features/auth/modules/login/LoginForm.tsx',
      'src/features/auth/modules/register/RegisterForm.tsx',
      'src/features/auth/modules/reset-password/ForgotPasswordForm.tsx',
      'src/features/auth/modules/reset-password/ResetPasswordForm.tsx',
    ];

    const violations = targetForms.flatMap((relativePath) => {
      const source = fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');
      const hasHelperImport = source.includes(
        "import { translateAuthError } from '../../model/utils/translate-auth-error';",
      );
      const hasHelperUsage = source.includes('translateAuthError(t, message)');

      return hasHelperImport && hasHelperUsage ? [] : [relativePath];
    });

    expect(violations).toEqual([]);
  });

  test('verify-code form uses extracted OTP input component and no inline InputOTPSlot block', () => {
    const source = fs.readFileSync(
      path.resolve(repoRoot, 'src/features/auth/modules/reset-password/VerifyCodeForm.tsx'),
      'utf8',
    );

    expect(source).toContain("import { VerificationCodeInput } from './ui/VerificationCodeInput';");
    expect(source).toContain('<VerificationCodeInput code={code} hasError={isError} onChange={setCode} />');
    expect(source).not.toContain('<InputOTPSlot');
  });
});
