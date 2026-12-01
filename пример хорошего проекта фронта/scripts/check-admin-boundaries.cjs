const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']);

function isSupportedSourceFile(filePath) {
  return SOURCE_EXTENSIONS.has(path.extname(filePath));
}

function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/');
}

function walkFiles(dirPath) {
  if (!fs.existsSync(dirPath)) {
    return [];
  }

  const files = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(fullPath));
      continue;
    }

    if (entry.isFile() && isSupportedSourceFile(fullPath)) {
      files.push(fullPath);
    }
  }

  return files;
}

function normalizeSpecifier(specifier) {
  return specifier.split('#')[0].split('?')[0];
}

function collectImportSpecifiers(sourceText, filePath) {
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);
  const importEntries = [];

  const appendSpecifier = (value, node) => {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    importEntries.push({
      specifier: value,
      line: line + 1,
      column: character + 1,
    });
  };

  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      appendSpecifier(node.moduleSpecifier.text, node.moduleSpecifier);
    }

    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      appendSpecifier(node.moduleSpecifier.text, node.moduleSpecifier);
    }

    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) {
        appendSpecifier(argument.text, argument);
      }
    }

    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteralLike(node.argument.literal)
    ) {
      appendSpecifier(node.argument.literal.text, node.argument.literal);
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return importEntries;
}

function stripKnownExtension(targetPath) {
  return targetPath.replace(/\.(?:[cm]?tsx?|jsx?)$/, '');
}

function resolveSpecifierToPath(specifier, importerFilePath, projectRoot) {
  if (specifier.startsWith('@/')) {
    return path.resolve(projectRoot, 'src', specifier.slice(2));
  }

  if (specifier.startsWith('/src/')) {
    return path.resolve(projectRoot, specifier.slice(1));
  }

  if (specifier.startsWith('src/')) {
    return path.resolve(projectRoot, specifier);
  }

  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return path.resolve(path.dirname(importerFilePath), specifier);
  }

  return null;
}

function isPathInsideDirectory(targetPath, directoryPath) {
  const relativePath = path.relative(directoryPath, targetPath);
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function normalizeProjectRelativePath(projectRoot, filePath) {
  return toPosixPath(path.relative(projectRoot, filePath));
}

function isResolvedInside(specifier, importerFilePath, projectRoot, directoryPath) {
  const normalizedSpecifier = normalizeSpecifier(specifier);
  if (!normalizedSpecifier) {
    return false;
  }

  const resolvedPath = resolveSpecifierToPath(normalizedSpecifier, importerFilePath, projectRoot);
  if (!resolvedPath) {
    return false;
  }

  return isPathInsideDirectory(stripKnownExtension(resolvedPath), directoryPath);
}

function addViolation(violations, projectRoot, filePath, importEntry, reason, type) {
  violations.push({
    filePath,
    specifier: importEntry.specifier,
    line: importEntry.line,
    column: importEntry.column,
    reason,
    type,
    relativeFilePath: normalizeProjectRelativePath(projectRoot, filePath),
  });
}

function findAdminBoundaryViolations(options = {}) {
  const projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : process.cwd();
  const srcRoot = options.srcRoot ? path.resolve(options.srcRoot) : path.join(projectRoot, 'src');
  const files = walkFiles(srcRoot);

  const adminFeatureRoot = path.join(srcRoot, 'features', 'admin');
  const adminPagesRoot = path.join(srcRoot, 'pages', 'admin');
  const routerRoot = path.join(srcRoot, 'app', 'providers', 'router');
  const layoutRoot = path.join(srcRoot, 'app', 'providers', 'layout');

  const forbiddenReferenceRoots = [
    path.join(srcRoot, 'features', 'company'),
    path.join(srcRoot, 'features', 'help-center'),
    path.join(srcRoot, 'features', 'dashboard'),
    path.join(srcRoot, 'pages', 'dashboard', 'settings'),
  ];

  const violations = [];

  for (const filePath of files) {
    const sourceText = fs.readFileSync(filePath, 'utf8');
    const importEntries = collectImportSpecifiers(sourceText, filePath);

    const importerIsAdminFeature = isPathInsideDirectory(filePath, adminFeatureRoot);
    const importerIsAdminPage = isPathInsideDirectory(filePath, adminPagesRoot);
    const importerIsRouter = isPathInsideDirectory(filePath, routerRoot);
    const importerIsLayout = isPathInsideDirectory(filePath, layoutRoot);

    for (const importEntry of importEntries) {
      const normalizedSpecifier = normalizeSpecifier(importEntry.specifier);

      if (!normalizedSpecifier) {
        continue;
      }

      const importsAdminFeature = isResolvedInside(normalizedSpecifier, filePath, projectRoot, adminFeatureRoot);
      const importsAdminPage = isResolvedInside(normalizedSpecifier, filePath, projectRoot, adminPagesRoot);

      if (!importerIsAdminFeature && importsAdminFeature && normalizedSpecifier !== '@/features/admin') {
        addViolation(
          violations,
          projectRoot,
          filePath,
          importEntry,
          "external consumers must import admin screens only from '@/features/admin'",
          'admin-feature-deep-import',
        );
      }

      if (!importerIsAdminPage && importsAdminPage && normalizedSpecifier !== '@/pages/admin') {
        addViolation(
          violations,
          projectRoot,
          filePath,
          importEntry,
          "external consumers must import admin pages only from '@/pages/admin'",
          'admin-page-deep-import',
        );
      }

      if (importerIsAdminPage && importsAdminFeature && normalizedSpecifier !== '@/features/admin') {
        addViolation(
          violations,
          projectRoot,
          filePath,
          importEntry,
          "admin pages stay thin and consume the feature through '@/features/admin' only",
          'admin-page-feature-surface',
        );
      }

      if ((importerIsRouter || importerIsLayout) && importsAdminFeature) {
        addViolation(
          violations,
          projectRoot,
          filePath,
          importEntry,
          'layout/router must integrate admin through the pages layer, not feature internals',
          'app-to-admin-feature',
        );
      }

      if ((importerIsAdminFeature || importerIsAdminPage || importerIsRouter || importerIsLayout) && importsAdminPage) {
        const isAllowedAppPagesImport = (importerIsRouter || importerIsLayout) && normalizedSpecifier === '@/pages/admin';
        const isInternalAdminPageImport = importerIsAdminPage;

        if (!isAllowedAppPagesImport && !isInternalAdminPageImport) {
          addViolation(
            violations,
            projectRoot,
            filePath,
            importEntry,
            "only app router/layout may consume admin pages, and only via '@/pages/admin'",
            'admin-pages-surface',
          );
        }
      }

      if (importerIsAdminFeature || importerIsAdminPage) {
        for (const forbiddenRoot of forbiddenReferenceRoots) {
          if (isResolvedInside(normalizedSpecifier, filePath, projectRoot, forbiddenRoot)) {
            addViolation(
              violations,
              projectRoot,
              filePath,
              importEntry,
              'admin runtime must not import company/help-center/dashboard/settings reference internals',
              'admin-reference-import',
            );
            break;
          }
        }
      }
    }
  }

  return {
    scannedFiles: files.length,
    violations,
  };
}

function formatViolation(violation) {
  return `${violation.relativeFilePath}:${violation.line}:${violation.column} -> "${violation.specifier}" (${violation.reason})`;
}

function runAdminBoundaryCheck(options = {}) {
  const stdout = options.stdout || console.log;
  const stderr = options.stderr || console.error;
  const result = findAdminBoundaryViolations(options);

  if (result.violations.length === 0) {
    stdout(
      `[admin-boundaries] OK: checked ${result.scannedFiles} files; admin runtime stays on '@/features/admin' and '@/pages/admin'.`,
    );
    return { ...result, ok: true };
  }

  stderr(`[admin-boundaries] ERROR: found ${result.violations.length} violation(s):`);
  for (const violation of result.violations) {
    stderr(`  - ${formatViolation(violation)}`);
  }
  stderr("[admin-boundaries] Fix deep imports and keep admin runtime isolated from company/help-center/dashboard/settings internals.");

  return { ...result, ok: false };
}

if (require.main === module) {
  const result = runAdminBoundaryCheck();
  process.exit(result.ok ? 0 : 1);
}

module.exports = {
  collectImportSpecifiers,
  findAdminBoundaryViolations,
  formatViolation,
  normalizeSpecifier,
  resolveSpecifierToPath,
  runAdminBoundaryCheck,
};
