import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');
const sharedApiRoot = path.resolve(repoRoot, 'src/shared/api');
const requestClientPath = path.resolve(sharedApiRoot, 'request-client.ts');
const sharedApiConfigPath = path.resolve(sharedApiRoot, 'config.ts');
const schemaCompatPath = path.resolve(sharedApiRoot, 'schema-compat.ts');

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

const isManualSharedApiFile = (filePath: string): boolean => {
  const relativePath = path.relative(sharedApiRoot, filePath).split(path.sep);
  const rootSegment = relativePath[0];

  return rootSegment !== 'kubb' && rootSegment !== 'schema';
};

describe('TASK-120 shared api boundary contracts', () => {
  it('manual shared/api does not import app/pages/features/widgets/entities internals', () => {
    const forbiddenPattern = /from ['"]@\/(app|pages|features|widgets|entities)\//;
    const files = collectSourceFiles(sharedApiRoot).filter(isManualSharedApiFile);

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

  it('request-client consumes local shared/api config instead of legacy instance or middleware layers', () => {
    const source = fs.readFileSync(requestClientPath, 'utf8');

    expect(source).toContain("from '@/shared/api/config';");
    expect(source).toContain('const baseURL = config.baseURL ?? API_CONFIG.API_BASE_URL;');
    expect(source).not.toContain("from '@/shared/config/api/config';");
    expect(source).not.toContain("from './instance';");
    expect(source).not.toContain("from './auth-middleware';");
  });

  it('direct kubb type imports are isolated to explicit compatibility files', () => {
    const files = collectSourceFiles(sharedApiRoot).filter(isManualSharedApiFile);
    const kubbImportPattern = /from ['"](\.\/kubb\/|@\/shared\/api\/kubb\/)/;
    const kubbImportViolations = files
      .filter((filePath) => filePath !== schemaCompatPath)
      .filter((filePath) => kubbImportPattern.test(fs.readFileSync(filePath, 'utf8')))
      .map((filePath) => path.relative(repoRoot, filePath));

    expect(kubbImportViolations).toEqual([]);

    const configSource = fs.readFileSync(sharedApiConfigPath, 'utf8');
    const schemaCompatSource = fs.readFileSync(schemaCompatPath, 'utf8');

    expect(configSource).toContain('VITE_API_BASE_URL');
    expect(configSource).toContain('VITE_WS_BASE_URL');
    expect(schemaCompatSource).toContain("from './kubb/types';");
  });
});
