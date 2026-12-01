import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const reviewRoot = path.resolve(repoRoot, 'src/features/meetings/review');
const editReviewDataHookPath = path.resolve(reviewRoot, 'model/hooks/use-edit-review-data.ts');
const projectUsersAdapterPath = path.resolve(
  repoRoot,
  'src/features/meetings/todo/model/api/use-todo-project-assignees.ts',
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

const isEditReviewHookFile = (filePath: string) =>
  /^use(EditReview|SummaryEditor|ReviewEditing|TranscriptRows).*\.(ts|tsx)$/.test(path.basename(filePath));

describe('TASK-126 meetings edit-review boundary contracts', () => {
  it('edit-review modules and hooks avoid deep imports from other feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(?!meetings\b)[^'"]+\/(model|modules|ui|lib)\//;
    const files = collectSourceFiles(reviewRoot).filter((filePath) => {
      return filePath.includes(`${path.sep}EditReviewTabs${path.sep}`) || isEditReviewHookFile(filePath);
    });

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

  it('useEditReviewData consumes project-users via todo owner-слой', () => {
    const hookSource = fs.readFileSync(editReviewDataHookPath, 'utf8');
    const adapterSource = fs.readFileSync(projectUsersAdapterPath, 'utf8');

    expect(hookSource).toContain("from '@/features/meetings/todo/model';");
    expect(hookSource).toContain('useTodoProjectAssignees(projectId);');
    expect(hookSource).not.toContain("from '@/features/projects';");
    expect(hookSource).not.toContain("from '@/features/projects/model/api/use-project-users';");

    expect(adapterSource).toContain("import { useProjectUsers } from '@/features/projects';");
    expect(adapterSource).not.toContain("from '@/features/projects/model/api/use-project-users';");
  });
});
