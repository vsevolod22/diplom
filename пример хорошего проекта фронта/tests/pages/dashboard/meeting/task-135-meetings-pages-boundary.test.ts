import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../');
const meetingPagesRoot = path.resolve(repoRoot, 'src/pages/dashboard/meeting');
const meetingPagePath = path.resolve(repoRoot, 'src/pages/dashboard/meeting/view/MeetingPage.tsx');
const meetingCommentsAreaPath = path.resolve(repoRoot, 'src/pages/dashboard/meeting/view/modules/MeetingCommentsArea.tsx');
const meetingInsightsTabsPath = path.resolve(repoRoot, 'src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx');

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

describe('TASK-135 meetings pages boundary contracts', () => {
  it('meeting pages avoid direct deep imports from feature internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/[^'"]+\/(model|modules|ui|lib|hooks)(\/|')/;
    const files = collectSourceFiles(meetingPagesRoot);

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

  it('MeetingPage and MeetingInsightsTabs consume meeting model contracts through direct feature public APIs', () => {
    const meetingPageSource = fs.readFileSync(meetingPagePath, 'utf8');
    const meetingCommentsAreaSource = fs.readFileSync(meetingCommentsAreaPath, 'utf8');
    const meetingInsightsTabsSource = fs.readFileSync(meetingInsightsTabsPath, 'utf8');

    expect(meetingPageSource).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(meetingPageSource).toContain("import type { MeetingCommentQuote } from '@/features/meetings';");
    expect(meetingCommentsAreaSource).toContain(
      "import { type MeetingCommentQuote, useMeetingChat } from '@/features/meetings';",
    );
    expect(meetingPageSource).not.toContain("from '@/features/meetings/model';");

    expect(meetingInsightsTabsSource).toContain("from '@/features/meetings';");
    expect(meetingInsightsTabsSource).toContain('useEditReviewStore');
    expect(meetingInsightsTabsSource).not.toContain("from '@/features/meetings/model';");
  });

  it('dashboard feature adapter is removed', () => {
    expect(
      fs.existsSync(path.resolve(repoRoot, 'src/pages/dashboard/model/adapters/feature-internals.ts')),
    ).toBe(false);
  });
});
