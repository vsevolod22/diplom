import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const dashboardRoot = path.resolve(repoRoot, 'src/pages/dashboard');
const adapterPath = path.resolve(dashboardRoot, 'model/adapters/feature-internals.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(fullPath);
    }
  }

  return files;
};

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-105 dashboard pages boundary contracts', () => {
  it('pages/dashboard keeps deep feature imports out of page files without a local super-barrel', () => {
    const forbiddenPattern = /from ['"]@\/features\/[^'"]+\/(model|modules|ui|lib|hooks)\//;
    const files = collectSourceFiles(dashboardRoot).filter((filePath) => filePath !== adapterPath);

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

  it('dashboard page-level super-barrel is removed', () => {
    expect(fs.existsSync(adapterPath)).toBe(false);
  });

  it('key dashboard pages import direct feature public APIs without the removed adapter', () => {
    const mainPageSource = readSource('src/pages/dashboard/main/MainPage.tsx');
    const meetingsPageSource = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const meetingPageSource = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const detailsDataSource = readSource('src/pages/dashboard/project-details/model/useProjectDetailsData.ts');
    const companyPageSource = readSource('src/pages/dashboard/company/CompanyPage.tsx');

    expect(mainPageSource).toContain("import { getMeetingItems } from '@/features/meetings';");
    expect(mainPageSource).toContain("import type { MeetingsSortBy, MeetingsSortDir } from '@/features/meetings';");
    expect(mainPageSource).not.toContain("from '@/features/meetings/model/utils/meetingList';");

    expect(meetingsPageSource).toContain(
      "import { getMeetingItems, getMeetingsNextCursor, meetingQueryKeys, type Meeting, type MeetingsSortBy, type MeetingsSortDir } from '@/features/meetings';",
    );
    expect(meetingsPageSource).toContain("import { useListProjects } from '@/features/projects';");
    expect(meetingsPageSource).not.toContain("from '@/features/meetings/model/api/meeting-query-keys';");

    expect(meetingPageSource).toContain("import { AskAiWidget } from '@/features/ai-chat';");
    expect(meetingPageSource).toContain("import type { MeetingCommentQuote } from '@/features/meetings';");
    expect(meetingPageSource).not.toContain("from '@/features/meetings/modules/comments-sidebar/CommentsSidebar';");

    expect(detailsDataSource).toContain("import { projectQueryKeys } from '@/features/projects';");
    expect(detailsDataSource).toContain(
      "import { getMeetingItems, getMeetingsNextCursor } from '@/features/meetings';",
    );
    expect(detailsDataSource).not.toContain("from '@/features/projects/model/api/project-query-keys';");

    expect(companyPageSource).toContain("from '@/features/company';");
    expect(companyPageSource).not.toMatch(/feature-internals/);
  });
});
