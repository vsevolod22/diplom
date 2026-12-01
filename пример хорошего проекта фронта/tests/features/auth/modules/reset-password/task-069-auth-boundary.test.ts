import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../../../');
const authRoot = path.resolve(repoRoot, 'src/features/auth');
const resetPasswordDir = path.resolve(repoRoot, 'src/features/auth/modules/reset-password');

const collectAuthSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectAuthSourceFiles(absolutePath));
      continue;
    }

    if (entry.isFile() && (absolutePath.endsWith('.ts') || absolutePath.endsWith('.tsx'))) {
      files.push(absolutePath);
    }
  }

  return files;
};

describe('TASK-069 auth boundary contracts', () => {
  test('src/features/auth/** does not import other features directly', () => {
    const forbiddenImportPattern = /from ['"]@\/features\/(?!auth\b)[^'"]+['"]/;
    const authFiles = collectAuthSourceFiles(authRoot);

    const violations = authFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenImportPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  test('password recovery forms use local AuthBackButton adapter', () => {
    const targetFiles = ['ForgotPasswordForm.tsx', 'VerifyCodeForm.tsx', 'ResetPasswordForm.tsx'].map(
      (filename) => path.resolve(resetPasswordDir, filename),
    );

    for (const filePath of targetFiles) {
      const source = fs.readFileSync(filePath, 'utf8');

      expect(source).toContain("import { AuthBackButton } from '../../ui/AuthBackButton';");
      expect(source).not.toContain("import { BackButton } from '@/features/dashboard';");
      expect(source).toContain('<AuthBackButton onClick={handleBack} />');
    }
  });
});
