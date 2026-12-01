import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const matrixPath = path.resolve(repoRoot, 'docs/help-center/help-center-execution-matrix.md');
const helpCenterRoot = path.resolve(repoRoot, 'src/features/help-center');
const pageRoot = path.resolve(repoRoot, 'src/pages/dashboard/help-center');
const docsRoot = path.resolve(repoRoot, 'docs/help-center');
const testsRoot = path.resolve(repoRoot, 'tests/features/help-center');

const readMatrix = (): string => fs.readFileSync(matrixPath, 'utf8');

const collectFiles = (dirPath: string, predicate: (entryName: string) => boolean): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectFiles(fullPath, predicate));
      continue;
    }

    if (entry.isFile() && predicate(entry.name)) {
      files.push(path.relative(repoRoot, fullPath));
    }
  }

  return files.sort();
};

describe('TASK-241 help-center execution matrix', () => {
  it('covers help-center runtime scope, docs, and existing tests', () => {
    const matrix = readMatrix();
    const runtimeFiles = [
      path.relative(repoRoot, path.resolve(pageRoot, 'HelpCenterPage.tsx')),
      path.relative(repoRoot, path.resolve(helpCenterRoot, 'index.ts')),
      ...collectFiles(helpCenterRoot, (entryName) => /\.(ts|tsx)$/.test(entryName) && !entryName.endsWith('.d.ts')),
    ];
    const docsFiles = collectFiles(docsRoot, (entryName) => entryName.endsWith('.md')).filter(
      (filePath) => filePath !== 'docs/help-center/help-center-execution-matrix.md',
    );
    const testFiles = collectFiles(testsRoot, (entryName) => entryName.endsWith('.test.ts'));

    [...runtimeFiles, ...docsFiles, ...testFiles].forEach((filePath) => {
      expect(matrix).toContain(`\`${filePath}\``);
    });
  });

  it('calls out required keep-zones and risk-zones', () => {
    const matrix = readMatrix();

    expect(matrix).toContain('`FAQAccordion` local UI state');
    expect(matrix).toContain('`src/features/help-center/model/modules/help-center-faq-topics.ts`');
    expect(matrix).toContain('`work_email`');
    expect(matrix).toContain('`company`');
    expect(matrix).toContain('`files[]`');
    expect(matrix).toContain('`HelpCenterHeader`');
    expect(matrix).toContain('`createFormControl` singleton');
    expect(matrix).toContain('`useSupportRequest`');
  });

  it('assigns suspect boundaries to target owners and next waves', () => {
    const matrix = readMatrix();

    expect(matrix).toContain('`src/features/help-center/model/api/use-help-center-faq.ts`');
    expect(matrix).toContain('`src/features/help-center/model/hooks/use-support-request.ts`');
    expect(matrix).toContain('`src/features/help-center/model/form/support-form.control.ts`');
    expect(matrix).toContain('`src/features/help-center/modules/SupportModal/SupportModal.tsx`');
    expect(matrix).toContain('`src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx`');
    expect(matrix).toContain('`TASK-242`');
    expect(matrix).toContain('`TASK-243`');
    expect(matrix).toContain('`TASK-244`');
    expect(matrix).toContain('`TASK-245`');
    expect(matrix).toContain('`TASK-246`');
    expect(matrix).toContain('`TASK-247`');
    expect(matrix).toContain('`Zustand`');
    expect(matrix).toContain('`RHF + Zod`');
    expect(matrix).toContain('`Kubb mutation boundary`');
  });
});
