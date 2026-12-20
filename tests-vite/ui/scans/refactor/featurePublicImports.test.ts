// @vitest-environment node
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, it } from 'vitest';

const PROJECT_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const FEATURES = new Set([
  'report-chat',
  'report-summary',
  'advisory-translation',
  'scan-create',
  'saved-report',
  'saved-package-lookup',
  'scan-package-impact',
  'scan-bulletin-checklist',
  'scan-history',
  'scan-status',
  'report-sources',
  'release-verification',
  'scan-sbom-watch',
]);
const SUMMARY_DISCLOSURE_ENTRY = 'src/features/report-summary/disclosure.ts';
const ACCOUNT_ROUTE = 'src/pages/auth/DemoAuthPage.tsx';
const MAIN_ENTRY = 'src/main.tsx';
const ADMIN_ENTRY = 'src/admin-app/main.tsx';
const HOME_DIRECTORY = 'src/pages/home/';
const SCAN_SHELL_DIRECTORY = 'src/widgets/scan-shell/';
const SCAN_SHELL_ENTRY = `${SCAN_SHELL_DIRECTORY}index.ts`;
const COMPARISON_DIRECTORY = 'src/features/scans/comparison/';
const COMPARISON_NAVIGATION = `${COMPARISON_DIRECTORY}navigation.ts`;
const COMPARISON_ANALYSIS = `${COMPARISON_DIRECTORY}analysis.ts`;
const COMPARISON_REPORTS = `${COMPARISON_DIRECTORY}reports.ts`;
const COMPARISON_PRESENTATION = `${COMPARISON_DIRECTORY}presentation.ts`;
const REPORT_DIRECTORY = 'src/features/scans/report/';
const REPORT_CONTROLS_ENTRY = `${REPORT_DIRECTORY}controls.ts`;
const REPORT_CONTROLS_DIRECTORY = `${REPORT_DIRECTORY}ui/controls/`;
const REPORT_SECTIONS_ENTRY = `${REPORT_DIRECTORY}sections.ts`;
const REPORT_SECTIONS_DIRECTORY = `${REPORT_DIRECTORY}sections/`;
const REPORT_ADVISORY_ENTRY = `${REPORT_DIRECTORY}advisory.ts`;
const REPORT_ADVISORY_COMPONENT = `${REPORT_DIRECTORY}ui/VulnAdvisoryCard/VulnAdvisoryCard.tsx`;
const REPORT_SECTION_MODEL = `${REPORT_DIRECTORY}model/reportSectionModel.ts`;
const SAVED_TARGET = 'src/features/saved-report/target.ts';
const SBOM_ROW = 'src/features/saved-report/sbom-row.ts';
const COMPARISON_VALUE_MODULES = new Set([
  'src/shared/api/scans/imageConfigReport.ts',
  'src/shared/api/scans/publicImageProfile.ts',
  'src/shared/api/scans/publicVulnerabilityIdentifiers.ts',
  'src/shared/api/scans/vulnAdvisory.ts',
]);
const PUBLIC_ENTRIES = new Set([
  ...Array.from(FEATURES, (feature) => `src/features/${feature}/index.ts`),
  SUMMARY_DISCLOSURE_ENTRY,
  SCAN_SHELL_ENTRY,
  COMPARISON_NAVIGATION,
  COMPARISON_ANALYSIS,
  COMPARISON_REPORTS,
  COMPARISON_PRESENTATION,
  REPORT_CONTROLS_ENTRY,
  REPORT_SECTIONS_ENTRY,
  REPORT_ADVISORY_ENTRY,
  SAVED_TARGET,
  SBOM_ROW,
  'src/features/saved-report/evidence.ts',
  'src/features/saved-report/record.ts',
  'src/features/saved-package-lookup/query.ts',
  'src/features/saved-package-lookup/ecosystem-select.ts',
  'src/features/scan-history/timeline.ts',
  'src/features/scan-history/package-history.ts',
  'src/features/release-verification/images.ts',
  'src/features/report-summary/navigation.ts',
  'src/features/report-sources/navigation.ts',
  'src/features/scan-status/state.ts',
]);
const TEST_PATHS = [
  '**/test/**',
  '**/tests/**',
  '**/__tests__/**',
  '**/tests-vite/**',
  '**/tests-e2e/**',
  '**/*.test.*',
  '**/*.spec.*',
];

function projectPath(fileName: string) {
  return relative(PROJECT_ROOT, fileName).split(sep).join('/');
}

function compilerOptions() {
  const configPath = resolve(PROJECT_ROOT, 'tsconfig.json');
  const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
  expect(error).toBeUndefined();
  const { options, errors } = ts.parseJsonConfigFileContent(config, ts.sys, PROJECT_ROOT);
  expect(errors).toEqual([]);

  return options;
}

function productionFileNames() {
  return ts.sys
    .readDirectory(resolve(PROJECT_ROOT, 'src'), ['.ts', '.tsx', '.mts', '.cts'], TEST_PATHS)
    .sort();
}

function readSource(fileName: string) {
  return ts.createSourceFile(fileName, readFileSync(fileName, 'utf8'), ts.ScriptTarget.Latest);
}

function moduleRequest(specifier: ts.StringLiteralLike) {
  return specifier.text.split(/[?#]/, 1)[0];
}

function resolveLocalModule(request: string, fileName: string, options: ts.CompilerOptions) {
  if (!/^(?:\.{1,2}(?:\/|$)|@\/)/.test(request) || /\.css$/i.test(request)) {
    return;
  }

  return ts.resolveModuleName(request, fileName, options, ts.sys).resolvedModule?.resolvedFileName;
}

function moduleSpecifier(node: ts.Node) {
  let value: ts.Node | undefined;

  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    value = node.moduleSpecifier;
  } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    value = node.argument.literal;
  } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    value = node.arguments[0];
  } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    value = node.moduleReference.expression;
  }

  return value && ts.isStringLiteralLike(value) ? value : undefined;
}

function staticRuntimeSpecifier(statement: ts.Statement) {
  if (
    (ts.isImportDeclaration(statement) && !statement.importClause?.isTypeOnly) ||
    (ts.isExportDeclaration(statement) && !statement.isTypeOnly) ||
    (ts.isImportEqualsDeclaration(statement) && !statement.isTypeOnly)
  ) {
    return moduleSpecifier(statement);
  }
}

function importViolation(importer: string, target: string) {
  if (importer.startsWith('src/features/') && target.startsWith('src/pages/')) {
    return 'Features must not import pages';
  }

  if (importer.startsWith('src/features/') && target.startsWith('src/widgets/')) {
    return 'Features must not import widgets';
  }

  if (importer.startsWith('src/shared/ui/') && target.startsWith('src/pages/')) {
    return 'Shared UI components must not import pages';
  }

  if (
    importer.startsWith('src/shared/') &&
    (target.startsWith('src/features/') || target.startsWith('src/widgets/'))
  ) {
    return 'Shared modules must not import features or widgets';
  }

  if (
    target.startsWith(SCAN_SHELL_DIRECTORY) &&
    !importer.startsWith(SCAN_SHELL_DIRECTORY) &&
    target !== SCAN_SHELL_ENTRY
  ) {
    return 'Use the public scan-shell entry instead of a private module';
  }

  if (
    target.startsWith(COMPARISON_DIRECTORY) &&
    !importer.startsWith(COMPARISON_DIRECTORY) &&
    !PUBLIC_ENTRIES.has(target)
  ) {
    return 'Use a public comparison entry instead of importing a private module';
  }

  if (
    target.startsWith(REPORT_CONTROLS_DIRECTORY) &&
    importer !== REPORT_CONTROLS_ENTRY &&
    !importer.startsWith(REPORT_CONTROLS_DIRECTORY)
  ) {
    return 'Use the public report controls entry instead of importing a private control';
  }

  if (
    !importer.startsWith(REPORT_DIRECTORY) &&
    (target.startsWith(REPORT_SECTIONS_DIRECTORY) ||
      target === REPORT_SECTION_MODEL ||
      target === REPORT_ADVISORY_COMPONENT)
  ) {
    return 'Use the public report sections or advisory entry instead of a private component';
  }

  const [src, layer, feature] = target.split('/');

  if (src !== 'src' || layer !== 'features' || !FEATURES.has(feature)) {
    return;
  }

  const featureDir = `src/features/${feature}`;

  if (importer.startsWith(`${featureDir}/`)) {
    if (target === `${featureDir}/index.ts` && !PUBLIC_ENTRIES.has(importer)) {
      return 'Internal modules should import the implementation directly, not their own index.ts';
    }
  } else if (!PUBLIC_ENTRIES.has(target)) {
    return 'Use the feature root or an agreed public entry instead of a private module';
  }
}

it('keeps production imports within layer boundaries and on public entries', () => {
  const options = compilerOptions();
  const unseenEntries = new Set(PUBLIC_ENTRIES);
  const violations: string[] = [];

  for (const fileName of productionFileNames()) {
    const importer = projectPath(fileName);
    unseenEntries.delete(importer);
    const source = readSource(fileName);

    function report(node: ts.Node, message: string) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      violations.push(`${importer}:${line + 1}: ${message}`);
    }

    function visit(node: ts.Node) {
      if (
        PUBLIC_ENTRIES.has(importer) &&
        ts.isExportDeclaration(node) &&
        (!node.exportClause || ts.isNamespaceExport(node.exportClause))
      ) {
        report(node, 'Use named exports instead of export * in a public entry');
      }

      const specifier = moduleSpecifier(node);

      if (specifier) {
        const resolved = resolveLocalModule(moduleRequest(specifier), fileName, options);

        if (resolved) {
          const target = projectPath(resolved);
          const violation = importViolation(importer, target);

          if (violation) {
            report(specifier, `${violation}: ${specifier.text} → ${target}`);
          }
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(source);
  }

  expect([...unseenEntries], 'Missing scan feature public entries').toEqual([]);
  expect(violations, violations.join('\n')).toEqual([]);
});

function localStylesheetPath(specifier: string, fileName: string) {
  const [request, query] = specifier.split('#', 1)[0].split('?', 2);

  if (!/\.css$/i.test(request)) {
    return;
  }

  const modes = new URLSearchParams(query);

  if (modes.has('url') || modes.has('raw') || modes.has('inline')) {
    return;
  }

  if (request.startsWith('@/pages/') || request.startsWith('@/features/')) {
    return projectPath(resolve(PROJECT_ROOT, 'src', request.slice('@/'.length)));
  }

  if (request.startsWith('/src/')) {
    return projectPath(resolve(PROJECT_ROOT, request.slice(1)));
  }

  if (/^\.{1,2}\//.test(request)) {
    return projectPath(resolve(dirname(fileName), request));
  }
}

function findStaticRuntimePaths(
  entries: string[],
  blocksFile: (path: string) => boolean,
  blocksRequest: (request: string, isLocalSource: boolean) => boolean,
) {
  const options = compilerOptions();
  const productionPaths = new Set(productionFileNames().map(projectPath));

  function findBlockedPath(fileName: string, visited: Set<string>): string[] | undefined {
    const importer = projectPath(fileName);

    if (visited.has(importer)) {
      return;
    }

    visited.add(importer);

    if (blocksFile(importer)) {
      return [importer];
    }

    for (const statement of readSource(fileName).statements) {
      const specifier = staticRuntimeSpecifier(statement);

      if (!specifier) {
        continue;
      }

      const request = moduleRequest(specifier);
      const resolved = resolveLocalModule(request, fileName, options);
      const isLocalSource = resolved !== undefined && productionPaths.has(projectPath(resolved));

      if (blocksRequest(request, isLocalSource)) {
        return [importer, request];
      }

      const stylesheet = localStylesheetPath(specifier.text, fileName);

      if (stylesheet && blocksFile(stylesheet)) {
        return [importer, stylesheet];
      }

      if (!isLocalSource) {
        continue;
      }

      const path = findBlockedPath(resolved, visited);

      if (path) {
        return [importer, ...path];
      }
    }
  }

  return entries.flatMap((entry) => {
    const path = findBlockedPath(resolve(PROJECT_ROOT, entry), new Set());

    return path ? [path.join(' → ')] : [];
  });
}

it('keeps feature, page and widget JSX in named component folders except route and layout entries', () => {
  const entries = new Set([
    ACCOUNT_ROUTE,
    `${HOME_DIRECTORY}HomePage.tsx`,
    'src/pages/auth/PasswordResetPage.tsx',
    'src/pages/scans/ScanComparePage.tsx',
    'src/pages/scans/GitHubComparePage.tsx',
    'src/pages/scans/GitHubScansPage.tsx',
    'src/pages/scans/ScanCreatePage.tsx',
    'src/pages/scans/ScanDetailPage.tsx',
    'src/pages/scans/ScanListPage.tsx',
    'src/pages/scans/ScanTimelinePage.tsx',
    'src/widgets/layout/SiteLayout.tsx',
  ]);
  const paths = productionFileNames().map(projectPath);
  expect([...entries].filter((entry) => !paths.includes(entry))).toEqual([]);

  const outliers = paths.filter((path) => {
    if (!/^src\/(?:features|pages|widgets)\/.+\.tsx$/.test(path) || entries.has(path)) {
      return false;
    }

    const segments = path.split('/');
    const fileName = segments.pop();

    return fileName !== `${segments.pop()}.tsx`;
  });
  expect(outliers).toEqual([]);
});

it('keeps shared UI modules in component groups, without a flat root or a global barrel', () => {
  const flatModules = productionFileNames()
    .map(projectPath)
    .filter((path) => /^src\/shared\/ui\/[^/]+$/.test(path));
  expect(flatModules).toEqual([]);
});

it('keeps the summary panel and its CSS off static paths from disclosure and account', () => {
  const eagerPaths = findStaticRuntimePaths(
    [SUMMARY_DISCLOSURE_ENTRY, ACCOUNT_ROUTE],
    (path) =>
      path === 'src/features/report-summary/index.ts' ||
      path === 'src/features/report-summary/ui/ScanSummaryPanel/ScanSummaryPanel.tsx',
    (request) => /(?:^|\/)scan-summary-panel\.css$/i.test(request),
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps home modules and styles imported from TS off static paths from both browser entries', () => {
  const eagerPaths = findStaticRuntimePaths(
    [MAIN_ENTRY, ADMIN_ENTRY],
    (path) => path.startsWith(HOME_DIRECTORY),
    () => false,
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps the Markdown renderer and chat editor off static paths from home, admin and scan entry points', () => {
  const entries = [
    MAIN_ENTRY,
    ADMIN_ENTRY,
    `${HOME_DIRECTORY}HomePage.tsx`,
    ACCOUNT_ROUTE,
    'src/pages/scans/ScanDetailPage.tsx',
    'src/features/report-chat/index.ts',
    'src/shared/ui/safe-markdown/index.ts',
  ];
  const eagerPaths = findStaticRuntimePaths(
    entries,
    (path) => /\/(?:SafeMarkdownRenderer|ChatMarkdownComposer)\.[cm]?tsx?$/.test(path),
    (request) => /^(?:streamdown|remark-gfm)(?:\/|$)|^@blocknote\//.test(request),
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps history and watch panels off both browser entries and the comparison route', () => {
  const eagerPaths = findStaticRuntimePaths(
    [MAIN_ENTRY, ADMIN_ENTRY, 'src/pages/scans/ScanComparePage.tsx'],
    (path) =>
      /^src\/features\/scan-(?:package-impact|bulletin-checklist|sbom-watch)\//.test(path) ||
      (path.startsWith('src/features/release-verification/') &&
        path !== 'src/features/release-verification/images.ts'),
    () => false,
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps timeline and package history independent of page modules and styles', () => {
  const pagePaths = findStaticRuntimePaths(
    ['src/features/scan-history/timeline.ts', 'src/features/scan-history/package-history.ts'],
    (path) => path.startsWith('src/pages/'),
    () => false,
  );
  expect(pagePaths, pagePaths.join('\n')).toEqual([]);
});

it('keeps comparison presentation out of shared reads and non-comparison routes', () => {
  const eagerPaths = findStaticRuntimePaths(
    [MAIN_ENTRY, ADMIN_ENTRY, 'src/pages/scans/ScanDetailPage.tsx', COMPARISON_REPORTS],
    (path) => path === COMPARISON_PRESENTATION || path.startsWith(`${COMPARISON_DIRECTORY}ui/`),
    () => false,
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps report sections out of browser entries and the exact advisory view', () => {
  const eagerPaths = findStaticRuntimePaths(
    [MAIN_ENTRY, ADMIN_ENTRY, REPORT_ADVISORY_ENTRY],
    (path) =>
      path === REPORT_SECTIONS_ENTRY ||
      path === REPORT_SECTION_MODEL ||
      path.startsWith(REPORT_SECTIONS_DIRECTORY),
    () => false,
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps saved report link and input contracts independent of UI and report reads', () => {
  const eagerPaths = findStaticRuntimePaths(
    [
      'src/features/saved-report/evidence.ts',
      'src/features/saved-package-lookup/query.ts',
      'src/features/release-verification/images.ts',
    ],
    (path) =>
      path.startsWith('src/pages/') ||
      /(?:\.tsx|\.css|\/(?:readSavedReport|readReportRecord|scanPackageLookup|httpScanTransport)\.ts)$/.test(
        path,
      ),
    (request, isLocalSource) => !isLocalSource && request !== 'zod',
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps the saved target and comparison analysis independent of UI and report reads', () => {
  const eagerPaths = findStaticRuntimePaths(
    [SAVED_TARGET, COMPARISON_ANALYSIS],
    (path) =>
      path.startsWith('src/pages/') ||
      path === COMPARISON_REPORTS ||
      (path.startsWith(COMPARISON_DIRECTORY) && path.endsWith('/loadScanComparison.ts')) ||
      (path.startsWith('src/features/saved-report/') &&
        path !== SAVED_TARGET &&
        path !== 'src/features/saved-report/model/savedTarget.ts') ||
      /\.(?:tsx|css)$/.test(path) ||
      (path.startsWith('src/shared/api/') && !COMPARISON_VALUE_MODULES.has(path)),
    (request, isLocalSource) => !isLocalSource && request !== 'zod',
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps SBOM row identities independent of the report readers and UI', () => {
  const eagerPaths = findStaticRuntimePaths(
    [SBOM_ROW],
    (path) => path !== SBOM_ROW,
    () => true,
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps comparison navigation independent of reports and analysis', () => {
  const eagerPaths = findStaticRuntimePaths(
    [COMPARISON_NAVIGATION],
    (path) => path !== COMPARISON_NAVIGATION && path !== `${COMPARISON_DIRECTORY}model/pairSearch.ts`,
    (_request, isLocalSource) => !isLocalSource,
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});

it('keeps navigation and pure scan contracts in local non-TSX source', () => {
  const entries = [
    'src/features/scans/report/navigation.ts',
    'src/features/scans/navigation.ts',
    'src/features/scans/report/paginationContract.ts',
    'src/features/scans/report/outcomeLabel.ts',
    'src/features/report-sources/navigation.ts',
    'src/features/scan-status/state.ts',
  ];
  const eagerPaths = findStaticRuntimePaths(
    entries,
    (path) => path.endsWith('.tsx'),
    (_request, isLocalSource) => !isLocalSource,
  );
  expect(eagerPaths, eagerPaths.join('\n')).toEqual([]);
});
