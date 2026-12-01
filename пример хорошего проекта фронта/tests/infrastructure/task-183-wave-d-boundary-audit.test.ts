import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../..');

const layerRoots = {
  app: path.resolve(repoRoot, 'src/app'),
  pages: path.resolve(repoRoot, 'src/pages'),
  features: path.resolve(repoRoot, 'src/features'),
  shared: path.resolve(repoRoot, 'src/shared'),
};

const allowedAppDeepFeatureImports: string[] = [];

const allowedFeatureCrossDeepImports: string[] = [];

const allowedPagesToAppImports: string[] = [];

const allowedPagesDeepFeatureBridgeFiles = new Set<string>();

const allowedNonAdapterPagesDeepFeatureImports: string[] = [];

const normalizePath = (targetPath: string): string => targetPath.split(path.sep).join('/');

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

const collectImports = (source: string): string[] => {
  const imports: string[] = [];
  const fromPattern = /from\s+['"]([^'"]+)['"]/g;
  const dynamicImportPattern = /import\(\s*['"]([^'"]+)['"]\s*\)/g;

  let match: RegExpExecArray | null;

  while ((match = fromPattern.exec(source))) {
    imports.push(match[1]);
  }

  while ((match = dynamicImportPattern.exec(source))) {
    imports.push(match[1]);
  }

  return imports;
};

const collectLayerImports = (
  layerRoot: string,
  matcher: (specifier: string, fileRelativePath: string) => boolean,
): string[] => {
  return collectSourceFiles(layerRoot)
    .map((filePath) => {
      const fileRelativePath = normalizePath(path.relative(repoRoot, filePath));
      const source = fs.readFileSync(filePath, 'utf8');
      const imports = collectImports(source);

      return imports
        .filter((specifier) => matcher(specifier, fileRelativePath))
        .map((specifier) => `${fileRelativePath} -> ${specifier}`);
    })
    .flat()
    .sort();
};

describe('TASK-183 Wave D cross-layer boundary audit', () => {
  it('page-level dashboard super-barrel is fully removed', () => {
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);
  });

  it('shared layer does not import app/pages/features', () => {
    const violations = collectLayerImports(
      layerRoots.shared,
      (specifier) => /^@\/(app|pages|features)\//.test(specifier),
    );

    expect(violations).toEqual([]);
  });

  it('features layer does not import app/pages', () => {
    const violations = collectLayerImports(layerRoots.features, (specifier) => /^@\/(app|pages)\//.test(specifier));

    expect(violations).toEqual([]);
  });

  it('app deep feature imports are limited to explicit app adapters', () => {
    const deepImports = collectLayerImports(
      layerRoots.app,
      (specifier) => /^@\/features\/[^/]+\/.+/.test(specifier),
    );

    expect(deepImports).toEqual(allowedAppDeepFeatureImports);
  });

  it('pages direct app imports are fully removed', () => {
    const pagesToAppImports = collectLayerImports(layerRoots.pages, (specifier) => /^@\/app\//.test(specifier));

    expect(pagesToAppImports).toEqual(allowedPagesToAppImports);
  });

  it('features cross-feature deep imports are frozen to documented debt list', () => {
    const violations = collectLayerImports(layerRoots.features, (specifier, fileRelativePath) => {
      const match = specifier.match(/^@\/features\/([^/]+)\/(.+)$/);
      if (!match) {
        return false;
      }

      const ownerFeature = fileRelativePath.split('/')[2];
      const targetFeature = match[1];

      return ownerFeature !== targetFeature;
    });

    expect(violations).toEqual(allowedFeatureCrossDeepImports);
  });

  it('pages non-adapter deep feature imports are fully removed', () => {
    const nonAdapterDeepFeatureImports = collectLayerImports(layerRoots.pages, (specifier, fileRelativePath) => {
      if (!/^@\/features\/[^/]+\/.+/.test(specifier)) {
        return false;
      }

      return !allowedPagesDeepFeatureBridgeFiles.has(fileRelativePath);
    });

    expect(nonAdapterDeepFeatureImports).toEqual(allowedNonAdapterPagesDeepFeatureImports);
  });
});
