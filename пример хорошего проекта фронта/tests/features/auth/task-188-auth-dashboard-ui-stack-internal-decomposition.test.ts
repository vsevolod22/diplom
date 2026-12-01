import fs from 'node:fs';
import path from 'node:path';

type RegistryEntry = {
  filePath: string;
  loc: number;
  hasInlineTypesOrProps: boolean;
  decompositionCandidate: boolean;
  candidateReason: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const authRoot = path.resolve(repoRoot, 'src/features/auth');
const dashboardRoot = path.resolve(repoRoot, 'src/features/dashboard');
const registerFormPath = path.resolve(authRoot, 'modules/register/RegisterForm.tsx');
const registerFormTypesPath = path.resolve(
  authRoot,
  'modules/register/model/types/register-form.types.ts',
);
const registryPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv');

const INLINE_TYPES_PATTERN =
  /(?:^|\n)\s*(?:export\s+)?interface\s+\w+\s*Props\b|(?:^|\n)\s*(?:export\s+)?type\s+\w+\s*Props\s*=|:\s*\{[^\n{}]*\}\s*\)|:\s*\{[^\n{}]*\}\s*=>|React\.FC<|\bFC</m;

const listTsxFiles = (directory: string): string[] => {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.resolve(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...listTsxFiles(absolutePath));
      continue;
    }

    if (entry.isFile() && absolutePath.endsWith('.tsx')) {
      files.push(absolutePath);
    }
  }

  return files;
};

const toRepoRelativePath = (absolutePath: string): string =>
  path.relative(repoRoot, absolutePath).split(path.sep).join('/');

const parseRegistry = (raw: string): RegistryEntry[] =>
  raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(1)
    .map((line) => {
      const [filePath, , locRaw, hasInlineRaw, candidateRaw, candidateReason] = line.split('\t');

      return {
        filePath,
        loc: Number(locRaw),
        hasInlineTypesOrProps: hasInlineRaw === 'yes',
        decompositionCandidate: candidateRaw === 'yes',
        candidateReason,
      };
    });

describe('TASK-188 auth + dashboard UI stack internal decomposition', () => {
  it('keeps auth/dashboard UI scope under 200 LOC and audits inline type hotspots', () => {
    const authTsxFiles = listTsxFiles(authRoot);
    const dashboardTsxFiles = listTsxFiles(dashboardRoot);
    const scopedTsxFiles = [...authTsxFiles, ...dashboardTsxFiles];

    expect(scopedTsxFiles.length).toBeGreaterThan(0);

    const over200Files = scopedTsxFiles
      .map((filePath) => ({
        filePath: toRepoRelativePath(filePath),
        loc: fs.readFileSync(filePath, 'utf8').split('\n').length,
      }))
      .filter((file) => file.loc > 200);

    expect(over200Files).toEqual([]);

    const inlineTypeHotspots = scopedTsxFiles
      .filter((filePath) => INLINE_TYPES_PATTERN.test(fs.readFileSync(filePath, 'utf8')))
      .map(toRepoRelativePath)
      .sort((left, right) => left.localeCompare(right));

    expect(inlineTypeHotspots).toEqual([]);
  });

  it('keeps register form as a container with extracted presentational contracts in model/types', () => {
    expect(fs.existsSync(registerFormTypesPath)).toBe(true);

    const registerFormTypesSource = fs.readFileSync(registerFormTypesPath, 'utf8');
    const registerFormSource = fs.readFileSync(registerFormPath, 'utf8');

    expect(registerFormTypesSource).toContain('export interface RegisterFormFieldsProps');
    expect(registerFormTypesSource).toContain('export interface RegisterFormActionsProps');
    expect(registerFormTypesSource).toContain('export type RegisterFormErrorTranslator');

    expect(registerFormSource).toContain("from './model/types/register-form.types';");
    expect(registerFormSource).toContain('const RegisterFormFields = (');
    expect(registerFormSource).toContain('const RegisterFormActions = (');
    expect(registerFormSource).toContain('<RegisterFormFields');
    expect(registerFormSource).toContain('<RegisterFormActions');
    expect(registerFormSource).toContain('buildRegisterSubmitPayload(data)');
    expect(registerFormSource).toContain('createAuthRouteHandler(navigate, \'login\')');
    expect(registerFormSource).toContain('handleSubmitRegister');
    expect(registerFormSource).not.toContain('interface RegisterForm');
  });

  it('keeps dashboard UI boundary as a thin passthrough module', () => {
    const featureIndexPath = path.resolve(dashboardRoot, 'index.ts');
    const featureBackButtonPath = path.resolve(dashboardRoot, 'BackButton.tsx');
    const featureHeaderPath = path.resolve(dashboardRoot, 'DashboardPageHeader.tsx');
    const featureLayoutPath = path.resolve(dashboardRoot, 'DashboardPageLayout.tsx');
    const modulesIndexPath = path.resolve(dashboardRoot, 'modules/index.ts');

    const featureIndexSource = fs.readFileSync(featureIndexPath, 'utf8');
    const backButtonSource = fs.readFileSync(featureBackButtonPath, 'utf8');
    const headerSource = fs.readFileSync(featureHeaderPath, 'utf8');
    const layoutSource = fs.readFileSync(featureLayoutPath, 'utf8');
    const modulesIndexSource = fs.readFileSync(modulesIndexPath, 'utf8');

    expect(featureIndexSource).toContain(
      "export { BackButton, DashboardPageHeader, DashboardPageLayout } from './modules';",
    );
    expect(backButtonSource.trim()).toBe("export { BackButton } from './modules';");
    expect(headerSource.trim()).toBe("export { DashboardPageHeader } from './modules';");
    expect(layoutSource.trim()).toBe("export { DashboardPageLayout } from './modules';");
    expect(modulesIndexSource).toContain("from '@/shared/ui/DashboardShell';");
  });

  it('keeps task-187 Wave E registry metadata synced for auth/dashboard scope', () => {
    const registryEntries = parseRegistry(fs.readFileSync(registryPath, 'utf8'));
    const registryByPath = new Map(
      registryEntries
        .filter(
          (entry) =>
            entry.filePath.startsWith('src/features/auth/') ||
            entry.filePath.startsWith('src/features/dashboard/'),
        )
        .map((entry) => [entry.filePath, entry]),
    );

    const scopedFiles = [...listTsxFiles(authRoot), ...listTsxFiles(dashboardRoot)].map(toRepoRelativePath);

    expect(registryByPath.size).toBe(scopedFiles.length);

    scopedFiles.forEach((filePath) => {
      const registryEntry = registryByPath.get(filePath);
      expect(registryEntry).toBeDefined();

      const source = fs.readFileSync(path.resolve(repoRoot, filePath), 'utf8');
      const loc = source.split('\n').length;
      const hasInlineTypes = INLINE_TYPES_PATTERN.test(source);
      const expectedCandidate = loc > 200 || hasInlineTypes;
      const expectedReason = expectedCandidate
        ? [loc > 200 ? 'loc>200' : null, hasInlineTypes ? 'inline-types-props' : null]
            .filter(Boolean)
            .join(';')
        : '-';

      expect(registryEntry?.loc).toBe(loc);
      expect(registryEntry?.hasInlineTypesOrProps).toBe(hasInlineTypes);
      expect(registryEntry?.decompositionCandidate).toBe(expectedCandidate);
      expect(registryEntry?.candidateReason).toBe(expectedReason);
    });
  });
});
