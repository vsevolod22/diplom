import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const notificationsRoot = path.resolve(repoRoot, 'src/features/notifications');
const notificationDialogPath = path.resolve(repoRoot, 'src/features/notifications/NotificationDialog.tsx');
const notificationsDialogHookPath = path.resolve(notificationsRoot, 'model/use-notification-dialog.ts');
const notificationsAuthBoundaryPath = path.resolve(notificationsRoot, 'model/auth-boundary.ts');
const notificationsAccessTokenAdapterPath = path.resolve(
  notificationsRoot,
  'model/adapters/notifications-access-token.auth-adapter.ts',
);
const notificationsAccessTokenPortPath = path.resolve(
  notificationsRoot,
  'model/ports/notifications-access-token.port.ts',
);

const collectNotificationsSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectNotificationsSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-141 notifications component boundary contracts', () => {
  it('keeps cross-feature imports limited to auth feature barrel only', () => {
    const files = collectNotificationsSourceFiles(notificationsRoot).filter(
      (filePath) => filePath !== notificationsDialogHookPath,
    );

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => line.includes("from '@/features/") || line.includes('from "@/features/'))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(files).toContain(notificationDialogPath);
  });

  it('uses direct auth store import without internal subpath', () => {
    const dialogHookSource = fs.readFileSync(notificationsDialogHookPath, 'utf8');

    expect(dialogHookSource).toContain("import { useAuthStore } from '@/features/auth';");
    expect(dialogHookSource).toContain('useAuthStore((state) => state.access_token)');
    expect(dialogHookSource).not.toMatch(/from ['"]@\/features\/auth\/(model|modules|ui|lib)\//);

    expect(fs.existsSync(notificationsAuthBoundaryPath)).toBe(false);
    expect(fs.existsSync(notificationsAccessTokenAdapterPath)).toBe(false);
    expect(fs.existsSync(notificationsAccessTokenPortPath)).toBe(false);
  });
});
