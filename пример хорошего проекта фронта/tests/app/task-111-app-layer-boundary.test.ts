import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');
const appRoot = path.resolve(repoRoot, 'src/app');
const appAdaptersDir = path.resolve(appRoot, 'model/adapters');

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

describe('TASK-111 app layer boundary contracts', () => {
  it('src/app does not import feature internals directly outside feature public APIs', () => {
    const forbiddenPattern = /from ['"]@\/features\/[^'"]+\/(model|modules|ui|lib|api|hooks|utils|types)\//;
    const files = collectSourceFiles(appRoot);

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

  it('removes legacy auth app shims and keeps app imports on public APIs', () => {
    expect(collectSourceFiles(appAdaptersDir)).toEqual([]);
  });

  it('auth-related app modules consume auth dependencies through feature/app public APIs', () => {
    const appSessionManagerSource = readSource('src/app/session/app-session-manager.ts');
    const authInitializerSource = readSource('src/app/providers/Router/AuthInitializer.tsx');
    const authInitializerRefreshSource = readSource('src/app/providers/Router/auth-initializer-refresh.ts');
    const userLoaderSource = readSource('src/app/providers/Router/loader/userLoader.tsx');
    const authRouteSource = readSource('src/app/providers/Router/AuthRoute.tsx');
    const protectedRouteSource = readSource('src/app/providers/Router/ProtectedRoute.tsx');

    expect(appSessionManagerSource).toContain("from '@/features/auth';");
    expect(appSessionManagerSource).not.toContain('/model/adapters/');
    expect(appSessionManagerSource).not.toContain("from '@/features/auth/model/store';");

    expect(authInitializerSource).toContain("from '@/features/auth';");
    expect(authInitializerSource).toContain("from '@/app/session';");
    expect(authInitializerSource).not.toContain('/model/adapters/');
    expect(authInitializerSource).not.toContain("from '@/features/auth/model/store/authStore';");

    expect(authInitializerRefreshSource).toContain("from '@/features/auth';");
    expect(authInitializerRefreshSource).not.toContain('/model/adapters/');
    expect(authInitializerRefreshSource).not.toContain(
      "from '@/features/auth/model/api/refresh-token/refresh-token-response';",
    );

    expect(userLoaderSource).toContain("from '@/features/auth';");
    expect(userLoaderSource).toContain("from '@/app/session';");
    expect(userLoaderSource).not.toContain('/model/adapters/');
    expect(userLoaderSource).not.toContain("from '@/features/auth/model/api/users/current-user-query-options';");

    expect(authRouteSource).toContain("from '@/features/auth';");
    expect(authRouteSource).not.toContain('/model/adapters/');
    expect(authRouteSource).not.toContain("from '@/features/auth/model/store/authStore';");

    expect(protectedRouteSource).toContain("from '@/features/auth';");
    expect(protectedRouteSource).not.toContain('/model/adapters/');
    expect(protectedRouteSource).not.toContain("from '@/features/auth/model/store/authStore';");
  });
});
