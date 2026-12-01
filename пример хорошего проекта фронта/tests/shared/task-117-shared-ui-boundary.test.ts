import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');
const sharedUiRoot = path.resolve(repoRoot, 'src/shared/ui');
const countingNumberPath = path.resolve(
  sharedUiRoot,
  'animate-ui/primitives/texts/counting-number.tsx',
);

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

describe('TASK-117 shared ui boundary contracts', () => {
  it('shared ui does not import app/pages/features/widgets/entities internals', () => {
    const forbiddenPattern = /from ['"]@\/(app|pages|features|widgets|entities)\//;
    const files = collectSourceFiles(sharedUiRoot);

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

  it('shared ui uses explicit shared aliases instead of legacy root hooks/ui aliases', () => {
    const forbiddenPattern = /from ['"]@\/(hooks|ui)\//;
    const files = collectSourceFiles(sharedUiRoot);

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

  it('counting-number uses the shared in-view hook directly', () => {
    const countingNumberSource = fs.readFileSync(countingNumberPath, 'utf8');

    expect(countingNumberSource).toContain(
      "import { useIsInView, type UseIsInViewOptions } from '@/shared/hooks/useIsInView/useIsInView';",
    );
    expect(countingNumberSource).toContain('const { ref: localRef, isInView } = useIsInView(');
    expect(countingNumberSource).not.toContain("from '@/hooks/use-is-in-view';");
  });
});
