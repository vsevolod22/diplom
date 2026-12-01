import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');

const targetFiles = [
  'src/pages/dashboard/meeting/view/MeetingPage.tsx',
  'src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx',
  'src/pages/dashboard/meeting/view/ui/ExportInsightsDialog.tsx',
  'src/pages/dashboard/project-details/ProjectDetailsPage.tsx',
  'src/pages/dashboard/meeting/list/MeetingsPage.tsx',
  'src/pages/dashboard/meeting/view/ui/MeetingVideoPlayer.tsx',
  'src/pages/dashboard/main/MainPage.tsx',
] as const;

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

const getLineCount = (relativePath: string): number => readSource(relativePath).split('\n').length;

describe('TASK-208 pages UI critical pass', () => {
  it('keeps all target pages TSX files within the <=200 LOC cap', () => {
    const oversized = targetFiles
      .map((filePath) => ({ filePath, lineCount: getLineCount(filePath) }))
      .filter(({ lineCount }) => lineCount > 200);

    expect(oversized).toEqual([]);
  });

  it('preserves extracted page-level UI composition for meeting, dashboard and export flows', () => {
    const meetingPageSource = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const insightsTabsSource = readSource('src/pages/dashboard/meeting/view/modules/MeetingInsightsTabs.tsx');
    const exportDialogSource = readSource('src/pages/dashboard/meeting/view/ui/ExportInsightsDialog.tsx');
    const projectDetailsPageSource = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');
    const meetingsPageSource = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const meetingVideoPlayerSource = readSource('src/pages/dashboard/meeting/view/ui/MeetingVideoPlayer.tsx');
    const mainPageSource = readSource('src/pages/dashboard/main/MainPage.tsx');

    expect(meetingPageSource).toContain("import { MeetingCommentsArea } from './modules/MeetingCommentsArea';");
    expect(meetingPageSource).toContain("import { MeetingMainContent } from './modules/MeetingMainContent';");

    expect(insightsTabsSource).toContain("import { MeetingInsightsTabsHeader } from './MeetingInsightsTabsHeader';");
    expect(insightsTabsSource).toContain('exportTriggerRef={exportTriggerRef}');

    expect(exportDialogSource).toContain("import { ExportInsightsDialogContent } from './ExportInsightsDialogContent';");
    expect(exportDialogSource).toContain("import { buildInitialForm, providersByTab } from './export-insights.constants';");
    expect(exportDialogSource).toContain("import type { ExportFormState, ExportInsightsDialogProps, ExportTab, TodoOption } from './ExportInsightsDialog.types';");

    expect(projectDetailsPageSource).toContain("import { ProjectDetailsPageContent } from './modules/ProjectDetailsPageContent';");
    expect(projectDetailsPageSource).toContain("import { type ProjectMeetingsSortBy, type ProjectMeetingsSortDir, useProjectDetailsData } from '@/pages/dashboard/project-details/model/useProjectDetailsData';");

    expect(meetingsPageSource).toContain("import { MeetingsPageHeader } from './modules/MeetingsPageHeader';");
    expect(meetingsPageSource).toContain("import { useMeetingsInfiniteScroll } from './model/hooks/useMeetingsInfiniteScroll';");

    expect(meetingVideoPlayerSource).toContain("import { buildChaptersTrack } from '../model/buildChaptersTrack';");
    expect(meetingVideoPlayerSource).toContain("import { MediaPlayer, MediaPlayerAudio, MediaPlayerControls");

    expect(mainPageSource).toContain("import { DashboardProjectsSection } from './ui/DashboardProjectsSection';");
    expect(mainPageSource).toContain("import { MainPageFallback } from './ui/MainPageFallback';");
    expect(mainPageSource).toContain("import { MainPageQuickActions } from './ui/MainPageQuickActions';");
  });
});
