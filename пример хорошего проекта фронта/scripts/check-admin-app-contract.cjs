const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']);
const SCREEN_SEGMENT_PATTERN = /(^|\/|\\)screens?(\/|\\)/;
const SCREEN_FILE_PATTERN = /Screen\.[cm]?[jt]sx?$/;

function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/');
}

function isSupportedSourceFile(filePath) {
  return SOURCE_EXTENSIONS.has(path.extname(filePath));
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

function readFileOrEmpty(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
}

function checkBootstrap(projectRoot) {
  const issues = [];
  const indexHtml = readFileOrEmpty(path.join(projectRoot, 'index.html'));
  const adminHtml = readFileOrEmpty(path.join(projectRoot, 'admin.html'));
  const viteConfig = readFileOrEmpty(path.join(projectRoot, 'vite.config.ts'));
  const viteAdminConfig = readFileOrEmpty(path.join(projectRoot, 'vite.admin.config.ts'));

  if (!indexHtml.includes('/src/main.tsx')) {
    issues.push('`index.html` должен грузить только `/src/main.tsx`.');
  }

  if (indexHtml.includes('/src/admin-app/main.tsx')) {
    issues.push('`index.html` не должен грузить `/src/admin-app/main.tsx`.');
  }

  if (!adminHtml.includes('/src/admin-app/main.tsx')) {
    issues.push('`admin.html` должен грузить `/src/admin-app/main.tsx`.');
  }

  if (!viteAdminConfig.includes('admin.html')) {
    issues.push('`vite.admin.config.ts` должен ссылаться на `admin.html` как на entrypoint.');
  }

  if (!viteAdminConfig.includes("outDir: 'dist-admin'")) {
    issues.push('`vite.admin.config.ts` должен собирать admin-app в отдельный `dist-admin`.');
  }

  if (viteConfig.includes('admin.html') || viteConfig.includes('src/admin-app/main.tsx')) {
    issues.push('`vite.config.ts` не должен переиспользовать admin-app entrypoint.');
  }

  return issues;
}

function checkFeatureContract(projectRoot) {
  const featuresRoot = path.join(projectRoot, 'src', 'admin-app', 'features');
  const adminSharedRoot = path.join(projectRoot, 'src', 'admin-app', 'shared');
  const allowedSharedApiRoot = path.join(projectRoot, 'src', 'shared', 'api');
  const forbiddenRoots = [
    path.join(projectRoot, 'src', 'app'),
    path.join(projectRoot, 'src', 'pages'),
    path.join(projectRoot, 'src', 'features'),
  ];

  const issues = [];

  if (!fs.existsSync(featuresRoot)) {
    issues.push('Не найдена директория `src/admin-app/features`.' );
    return issues;
  }

  const featureEntries = fs
    .readdirSync(featuresRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const featureName of featureEntries) {
    const featureRoot = path.join(featuresRoot, featureName);
    const topLevelEntries = fs.readdirSync(featureRoot, { withFileTypes: true });
    const topLevelFiles = topLevelEntries
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();

    if (topLevelFiles.length !== 1 || topLevelFiles[0] !== 'index.ts') {
      issues.push(
        `Feature \`${featureName}\` должен держать в корне только публичный \`index.ts\` (сейчас: ${topLevelFiles.join(', ') || 'нет файлов'}).`,
      );
    }

    for (const requiredDir of ['model', 'modules', 'ui']) {
      if (!topLevelEntries.some((entry) => entry.isDirectory() && entry.name === requiredDir)) {
        issues.push(`Feature \`${featureName}\` должен содержать директорию \`${requiredDir}\`.`);
      }
    }

    const featureFiles = walkFiles(featureRoot);
    const rootIndexFile = path.join(featureRoot, 'index.ts');
    const rootIndexContent = readFileOrEmpty(rootIndexFile);

    if (!rootIndexContent.includes('./modules/')) {
      issues.push(`Feature \`${featureName}\` должен экспортировать public entry из \`modules/**\` через \`index.ts\`.`);
    }

    let usesAdminShared = false;

    for (const filePath of featureFiles) {
      const relativeFilePath = toPosixPath(path.relative(projectRoot, filePath));
      if (SCREEN_SEGMENT_PATTERN.test(relativeFilePath) || SCREEN_FILE_PATTERN.test(path.basename(filePath))) {
        issues.push(`Feature \`${featureName}\` содержит screen-only artifact: \`${relativeFilePath}\`.`);
      }

      const sourceText = fs.readFileSync(filePath, 'utf8');
      const importEntries = collectImportSpecifiers(sourceText, filePath);

      for (const importEntry of importEntries) {
        const resolvedImportPath = resolveSpecifierToPath(normalizeSpecifier(importEntry.specifier), filePath, projectRoot);
        if (!resolvedImportPath) {
          continue;
        }

        if (isPathInsideDirectory(resolvedImportPath, adminSharedRoot)) {
          usesAdminShared = true;
          continue;
        }

        if (isPathInsideDirectory(resolvedImportPath, allowedSharedApiRoot)) {
          continue;
        }

        if (forbiddenRoots.some((forbiddenRoot) => isPathInsideDirectory(resolvedImportPath, forbiddenRoot))) {
          issues.push(
            `Feature \`${featureName}\` не должен импортировать main-app layer: \`${relativeFilePath}:${importEntry.line}:${importEntry.column}\` -> \`${importEntry.specifier}\`.`,
          );
        }
      }
    }

    if (!usesAdminShared) {
      issues.push(`Feature \`${featureName}\` должен переиспользовать хотя бы один unit из \`src/admin-app/shared/**\`.`);
    }
  }

  return issues;
}

function runAdminAppContractCheck(options = {}) {
  const stdout = options.stdout || console.log;
  const stderr = options.stderr || console.error;
  const projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : process.cwd();
  const issues = [...checkBootstrap(projectRoot), ...checkFeatureContract(projectRoot)];

  if (issues.length === 0) {
    stdout('[admin-app-contract] OK: bootstrap isolation and feature contract checks passed.');
    return { ok: true, issues: [] };
  }

  stderr(`[admin-app-contract] ERROR: found ${issues.length} issue(s):`);
  for (const issue of issues) {
    stderr(`  - ${issue}`);
  }

  return { ok: false, issues };
}

if (require.main === module) {
  const result = runAdminAppContractCheck();
  process.exit(result.ok ? 0 : 1);
}

module.exports = {
  checkBootstrap,
  checkFeatureContract,
  runAdminAppContractCheck,
};
