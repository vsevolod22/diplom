import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const packageJsonPath = path.join(repoRoot, 'package.json');
const docPath = path.join(repoRoot, 'docs', 'kubb', 'api-layer-release-readiness.md');
const srcRoot = path.join(repoRoot, 'src');

const walkFiles = (dirPath: string): string[] => {
  if (!fs.existsSync(dirPath)) {
    return [];
  }

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(fullPath));
      continue;
    }

    if (entry.isFile() && /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-060 API-layer release readiness', () => {
  test('package.json exposes the canonical local kubb pipeline', () => {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
      scripts?: Record<string, string>;
    };

    expect(pkg.scripts?.['kubb:generate']).toBe('pnpm exec kubb generate --config kubb.config.ts');
    expect(pkg.scripts?.['kubb:check']).toBe('pnpm run kubb:generate && pnpm run typecheck');
    expect(pkg.scripts?.api).toBe('pnpm run kubb:generate');
  });

  test('package.json no longer depends on openapi-react-query', () => {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };

    expect(pkg.dependencies?.['openapi-react-query']).toBeUndefined();
  });

  test('source code does not import openapi-react-query directly', () => {
    const sourceFiles = walkFiles(srcRoot);
    const offenders = sourceFiles.filter((filePath) => {
      const content = fs.readFileSync(filePath, 'utf8');
      return content.includes('openapi-react-query');
    });

    expect(offenders).toEqual([]);
  });

  test('release-readiness doc includes generation and verification commands', () => {
    const doc = fs.readFileSync(docPath, 'utf8');

    expect(doc).toContain('pnpm run kubb:generate');
    expect(doc).toContain('pnpm run kubb:check');
    expect(doc).toContain('src/shared/api/schema/main.yaml');
    expect(doc).toContain('src/shared/api/request-client.ts');
    expect(doc).toContain('pnpm run build');
    expect(doc).toContain('pnpm exec jest');
    expect(doc).toContain('Release-readiness checklist');
    expect(doc).toContain('Residual risks');
    expect(doc).toContain('docs/kubb/post-migration-contract.md');
  });
});
