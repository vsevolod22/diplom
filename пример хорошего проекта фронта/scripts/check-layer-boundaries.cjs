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

function isPathInsideDirectory(targetPath, directoryPath) {
  const relativePath = path.relative(directoryPath, targetPath);
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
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

function isForbiddenImport(specifier, importerFilePath, projectRoot, featuresRoot) {
  const normalizedSpecifier = normalizeSpecifier(specifier);
  if (!normalizedSpecifier) {
    return false;
  }

  if (normalizedSpecifier === '@/features' || normalizedSpecifier.startsWith('@/features/')) {
    return true;
  }

  const resolvedImportPath = resolveSpecifierToPath(normalizedSpecifier, importerFilePath, projectRoot);
  if (!resolvedImportPath) {
    return false;
  }

  return isPathInsideDirectory(resolvedImportPath, featuresRoot);
}

function findLayerBoundaryViolations(options = {}) {
  const projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : process.cwd();
  const sharedRoot = options.sharedRoot ? path.resolve(options.sharedRoot) : path.join(projectRoot, 'src', 'shared');
  const featuresRoot = options.featuresRoot ? path.resolve(options.featuresRoot) : path.join(projectRoot, 'src', 'features');

  const sharedFiles = walkFiles(sharedRoot);
  const violations = [];

  for (const filePath of sharedFiles) {
    const sourceText = fs.readFileSync(filePath, 'utf8');
    const importEntries = collectImportSpecifiers(sourceText, filePath);

    for (const importEntry of importEntries) {
      if (isForbiddenImport(importEntry.specifier, filePath, projectRoot, featuresRoot)) {
        violations.push({
          filePath,
          specifier: importEntry.specifier,
          line: importEntry.line,
          column: importEntry.column,
        });
      }
    }
  }

  return {
    scannedFiles: sharedFiles.length,
    violations,
  };
}

function formatViolation(violation, projectRoot) {
  const relativeFilePath = toPosixPath(path.relative(projectRoot, violation.filePath));
  return `${relativeFilePath}:${violation.line}:${violation.column} -> "${violation.specifier}"`;
}

function runLayerBoundaryCheck(options = {}) {
  const stdout = options.stdout || console.log;
  const stderr = options.stderr || console.error;
  const result = findLayerBoundaryViolations(options);
  const projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : process.cwd();

  if (result.violations.length === 0) {
    stdout(`[layer-boundaries] OK: checked ${result.scannedFiles} files in src/shared; forbidden imports not found.`);
    return { ...result, ok: true };
  }

  stderr(
    `[layer-boundaries] ERROR: found ${result.violations.length} forbidden import(s) from shared/* to features/*:`,
  );
  for (const violation of result.violations) {
    stderr(`  - ${formatViolation(violation, projectRoot)}`);
  }
  stderr('[layer-boundaries] Move shared logic to shared/* or inject dependencies from app/features layers.');

  return { ...result, ok: false };
}

if (require.main === module) {
  const result = runLayerBoundaryCheck();
  process.exit(result.ok ? 0 : 1);
}

module.exports = {
  collectImportSpecifiers,
  findLayerBoundaryViolations,
  formatViolation,
  isForbiddenImport,
  normalizeSpecifier,
  resolveSpecifierToPath,
  runLayerBoundaryCheck,
};
