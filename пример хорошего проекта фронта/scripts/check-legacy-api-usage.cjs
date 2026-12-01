const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']);
const LEGACY_API_INSTANCE_ALIAS = '@/shared/api/instance';
const LEGACY_RQ_CLIENT_ALIAS = '@/shared/api/legacy/rq-client';

function isSupportedSourceFile(filePath) {
  return SOURCE_EXTENSIONS.has(path.extname(filePath));
}

function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/');
}

function normalizeProjectRelativePath(projectRoot, filePath) {
  const relativePath = path.isAbsolute(filePath) ? path.relative(projectRoot, filePath) : filePath;
  return toPosixPath(relativePath).replace(/^\.\//, '');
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

function stripKnownExtension(filePath) {
  for (const extension of SOURCE_EXTENSIONS) {
    if (filePath.endsWith(extension)) {
      return filePath.slice(0, -extension.length);
    }
  }

  return filePath;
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

function collectImportEntries(sourceText, filePath) {
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);
  const entries = [];

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteralLike(statement.moduleSpecifier)) {
      continue;
    }

    const importClause = statement.importClause;
    const importedNames = [];
    let hasNamespaceImport = false;

    if (importClause?.namedBindings) {
      if (ts.isNamespaceImport(importClause.namedBindings)) {
        hasNamespaceImport = true;
      }

      if (ts.isNamedImports(importClause.namedBindings)) {
        for (const specifier of importClause.namedBindings.elements) {
          importedNames.push(specifier.propertyName?.text ?? specifier.name.text);
        }
      }
    }

    const { line, character } = sourceFile.getLineAndCharacterOfPosition(statement.moduleSpecifier.getStart(sourceFile));
    entries.push({
      specifier: statement.moduleSpecifier.text,
      importedNames,
      hasNamespaceImport,
      line: line + 1,
      column: character + 1,
    });
  }

  return entries;
}

function isModuleImport(specifier, importerFilePath, projectRoot, expectedAlias, expectedAbsolutePathWithoutExtension) {
  const normalizedSpecifier = normalizeSpecifier(specifier);
  if (!normalizedSpecifier) {
    return false;
  }

  if (normalizedSpecifier === expectedAlias) {
    return true;
  }

  const resolvedPath = resolveSpecifierToPath(normalizedSpecifier, importerFilePath, projectRoot);
  if (!resolvedPath) {
    return false;
  }

  const normalizedResolvedPath = stripKnownExtension(resolvedPath);
  return normalizedResolvedPath === expectedAbsolutePathWithoutExtension;
}

function findLegacyApiImportViolations(options = {}) {
  const projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : process.cwd();
  const srcRoot = options.srcRoot ? path.resolve(options.srcRoot) : path.join(projectRoot, 'src');
  const instancePath = path.join(projectRoot, 'src', 'shared', 'api', 'instance');
  const legacyRqClientPath = path.join(projectRoot, 'src', 'shared', 'api', 'legacy', 'rq-client');

  const files = walkFiles(srcRoot);
  const legacyImporterFiles = new Set();
  const violations = [];

  for (const filePath of files) {
    const sourceText = fs.readFileSync(filePath, 'utf8');
    const importEntries = collectImportEntries(sourceText, filePath);
    const relativeFilePath = normalizeProjectRelativePath(projectRoot, filePath);

    for (const importEntry of importEntries) {
      if (isModuleImport(importEntry.specifier, filePath, projectRoot, LEGACY_API_INSTANCE_ALIAS, instancePath)) {
        const importsLegacyClient =
          importEntry.hasNamespaceImport ||
          importEntry.importedNames.includes('rqClient') ||
          importEntry.importedNames.includes('publicRqClient');

        if (importsLegacyClient) {
          violations.push({
            filePath,
            line: importEntry.line,
            column: importEntry.column,
            specifier: importEntry.specifier,
            reason:
              "legacy client API was removed from '@/shared/api/instance'; use '@/shared/api/kubb' (or request-client)",
            type: 'instance-legacy-client',
          });
        }
      }

      if (isModuleImport(importEntry.specifier, filePath, projectRoot, LEGACY_RQ_CLIENT_ALIAS, legacyRqClientPath)) {
        legacyImporterFiles.add(relativeFilePath);
        violations.push({
          filePath,
          line: importEntry.line,
          column: importEntry.column,
          specifier: importEntry.specifier,
          reason: "zero-legacy policy: import is forbidden; use '@/shared/api/kubb' (or request-client)",
          type: 'unauthorized-legacy-importer',
        });
      }
    }
  }

  return {
    scannedFiles: files.length,
    legacyImporterFiles: [...legacyImporterFiles].sort(),
    violations,
  };
}

function formatViolation(violation, projectRoot) {
  const relativeFilePath = normalizeProjectRelativePath(projectRoot, violation.filePath);
  return `${relativeFilePath}:${violation.line}:${violation.column} -> "${violation.specifier}" (${violation.reason})`;
}

function runLegacyApiUsageCheck(options = {}) {
  const stdout = options.stdout || console.log;
  const stderr = options.stderr || console.error;
  const projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : process.cwd();
  const result = findLegacyApiImportViolations(options);

  if (result.violations.length === 0) {
    stdout(
      `[legacy-api] OK: checked ${result.scannedFiles} files in src; compatibility imports count=${result.legacyImporterFiles.length}.`,
    );
    return { ...result, ok: true };
  }

  stderr(`[legacy-api] ERROR: found ${result.violations.length} violation(s):`);
  for (const violation of result.violations) {
    stderr(`  - ${formatViolation(violation, projectRoot)}`);
  }
  stderr(
    "[legacy-api] Import new code from '@/shared/api/kubb' (or request-client). Legacy compatibility imports are forbidden.",
  );

  return { ...result, ok: false };
}

if (require.main === module) {
  const result = runLegacyApiUsageCheck();
  process.exit(result.ok ? 0 : 1);
}

module.exports = {
  collectImportEntries,
  findLegacyApiImportViolations,
  formatViolation,
  normalizeSpecifier,
  resolveSpecifierToPath,
  runLegacyApiUsageCheck,
};
