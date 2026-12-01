import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-116 shared hooks+utils integration contracts', () => {
  it('settings keeps shared theme and language hooks wired through shared provider contract', () => {
    const settingsPage = readSource('src/pages/dashboard/settings/SettingsPage.tsx');
    const themeProvider = readSource('src/app/providers/Theme/ThemeProvider.tsx');
    const appProviders = readSource('src/app/providers/index.ts');
    const useTheme = readSource('src/shared/hooks/useTheme/useTheme.ts');
    const themeContext = readSource('src/shared/hooks/useTheme/theme-provider-context.ts');

    expect(settingsPage.source).toContain("import { type Theme, useLanguage, useTheme } from '@/shared/hooks';");
    expect(settingsPage.source).toContain('const { language, changeLanguage } = useLanguage();');
    expect(settingsPage.source).toContain('const { setTheme, theme } = useTheme();');

    expect(themeProvider.source).toContain("from './model/theme-provider-boundary';");
    expect(appProviders.source).toContain(
      "export { ThemeProviderContext, type Theme } from './Theme/model/theme-provider-boundary';",
    );
    expect(useTheme.source).toContain('useContext(ThemeProviderContext)');
    expect(useTheme.source).toContain("throw new Error('useTheme must be used within a ThemeProvider');");
    expect(themeContext.source).toContain("export type Theme = 'dark' | 'light' | 'system';");
  });

  it('meetings/projects/help-center pages keep responsive and in-view shared hooks contracts', () => {
    const meetingsPage = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const meetingsInfiniteScroll = readSource(
      'src/pages/dashboard/meeting/list/model/hooks/useMeetingsInfiniteScroll.ts',
    );
    const projectDetailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');
    const projectMeetingsInfiniteScroll = readSource(
      'src/pages/dashboard/project-details/model/hooks/useProjectMeetingsInfiniteScroll.ts',
    );
    const helpCenterView = readSource('src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
    const dashboardHeader = readSource('src/shared/ui/DashboardShell/DashboardPageHeader.tsx');

    expect(meetingsPage.source).toContain("import { useDebounceValue, useIsMobile } from '@/shared/hooks';");
    expect(meetingsPage.source).toContain(
      "import { useMeetingsInfiniteScroll } from './model/hooks/useMeetingsInfiniteScroll';",
    );
    expect(meetingsPage.source).toContain('const debouncedSearch = useDebounceValue(search, 300);');
    expect(meetingsInfiniteScroll.source).toContain(
      'const { ref: meetingsEndRef, entries: meetingsEndEntries } = useIntersectionObserver({',
    );

    expect(projectDetailsPage.source).toContain("import { useIsMobile } from '@/shared/hooks';");
    expect(projectDetailsPage.source).toContain(
      "import { useProjectMeetingsInfiniteScroll } from './model/hooks/useProjectMeetingsInfiniteScroll';",
    );
    expect(projectMeetingsInfiniteScroll.source).toContain(
      'const wrappedRoot = useMemo(() => (scrollRoot ? isTarget.wrap(scrollRoot) : undefined), [scrollRoot]);',
    );

    expect(helpCenterView.source).toContain("import { useIsMobile } from '@/shared/hooks/useMobile/useMobile';");
    expect(dashboardHeader.source).toContain("import { useIsMobile } from '@/shared/hooks';");
  });

  it('meeting create/upload/settings models keep deferred reset integration through shared hook', () => {
    const createModel = readSource('src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts');
    const uploadModel = readSource('src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts');
    const meetingSettingsPageModel = readSource(
      'src/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model.ts',
    );
    const meetingSettingsDialogModel = readSource('src/features/meetings/form/model/hooks/use-meeting-settings-dialog-model.ts');

    expect(createModel.source).toContain("import { useDeferredReset } from '@/shared/hooks';");
    expect(createModel.source).toContain('const { scheduleReset, performImmediateReset } = useDeferredReset(() => {');

    expect(uploadModel.source).toContain("import { useDeferredReset } from '@/shared/hooks';");
    expect(uploadModel.source).toContain('const { scheduleReset, performImmediateReset } = useDeferredReset(() => {');

    expect(meetingSettingsPageModel.source).toContain("import { useDeferredReset } from '@/shared/hooks';");
    expect(meetingSettingsPageModel.source).toContain(
      'const { scheduleReset, cancelScheduledReset, performImmediateReset } = useDeferredReset(() => {',
    );

    expect(meetingSettingsDialogModel.source).toContain("import { useDeferredReset } from '@/shared/hooks';");
    expect(meetingSettingsDialogModel.source).toContain(
      'const { scheduleReset, cancelScheduledReset, performImmediateReset } = useDeferredReset(() => {',
    );
  });

  it('profile avatar flow keeps shared hook-to-hook composition with custom query modules', () => {
    const useProfileUser = readSource('src/shared/hooks/useProfileUser/useProfileUser.ts');
    const useImage = readSource('src/shared/hooks/useImage/useImage.ts');
    const useQuery = readSource('src/shared/hooks/useQuery/useQuery.ts');

    expect(useProfileUser.source).toContain("import { useImage } from '@/shared/hooks/useImage/useImage';");
    expect(useProfileUser.source).toContain(
      "import { buildAvatarCacheBustedUrl, normalizeAvatarUrl } from '@/shared/utils/avatarCache';",
    );
    expect(useProfileUser.source).toContain("const imageState = useImage(avatarUrl ?? '', {");

    expect(useImage.source).toContain("import { UseQueryOptions, UseQueryReturn, useQuery } from '../useQuery/useQuery';");
    expect(useImage.source).toContain('const effectiveEnabled = Boolean(src) && (options?.enabled ?? true);');
    expect(useImage.source).toContain('keys: [src, ...(options?.keys ?? [])],');

    expect(useQuery.source).toContain("from './model/modules/query-data';");
    expect(useQuery.source).toContain("from './model/modules/query-refetch-interval';");
    expect(useQuery.source).toContain("from './model/modules/query-request-action';");
    expect(useQuery.source).toContain("from './model/modules/query-retry';");
    expect(useQuery.source).toContain(
      "intervalIdRef.current = scheduleQueryRefetch(options?.refetchInterval, () => request('refetch'));",
    );
  });

  it('shared utils remain integrated in key page and shell modules', () => {
    const meetingMainContent = readSource('src/pages/dashboard/meeting/view/modules/MeetingMainContent.tsx');
    const projectDetailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');
    const projectMeetingsInfiniteScroll = readSource(
      'src/pages/dashboard/project-details/model/hooks/useProjectMeetingsInfiniteScroll.ts',
    );
    const companyPageModel = readSource('src/pages/dashboard/company/model/hooks/use-company-page-model.ts');
    const dashboardHeader = readSource('src/shared/ui/DashboardShell/DashboardPageHeader.tsx');

    expect(meetingMainContent.source).toContain("import { formatParticipantsText } from '@/shared/utils';");
    expect(meetingMainContent.source).toContain('text={formatParticipantsText(meeting.participants?.length ?? 0)}');

    expect(projectMeetingsInfiniteScroll.source).toContain("import { isTarget } from '@/shared/utils';");
    expect(projectMeetingsInfiniteScroll.source).toContain('isTarget.wrap(scrollRoot)');
    expect(projectDetailsPage.source).toContain(
      "import { useProjectMeetingsInfiniteScroll } from './model/hooks/useProjectMeetingsInfiniteScroll';",
    );

    expect(companyPageModel.source).toContain("import { formatParticipantsText } from '@/shared/utils';");
    expect(companyPageModel.source).toContain('memberCountLabel: formatParticipantsText(company?.membersCount ?? members.length),');

    expect(dashboardHeader.source).toContain("import { cn } from '@/shared/utils';");
  });

  it('shared hooks and utils barrels keep stable public exports for upper layers', () => {
    const hooksIndex = readSource('src/shared/hooks/index.ts');
    const utilsIndex = readSource('src/shared/utils/index.ts');

    expect(hooksIndex.source).toContain("export * from './useTheme/useTheme';");
    expect(hooksIndex.source).toContain("export * from './useQuery/useQuery';");
    expect(hooksIndex.source).toContain("export * from './useDeferredReset/useDeferredReset';");
    expect(hooksIndex.source).toContain("export * from './useDebounceValue/useDebounceValue';");
    expect(hooksIndex.source).toContain("export * from './useIntersectionObserver/useIntersectionObserver';");
    expect(hooksIndex.source).toContain("export * from './useProfileUser/useProfileUser';");

    expect(utilsIndex.source).toContain("export * from './cn/cn';");
    expect(utilsIndex.source).toContain("export * from './date/combineDateAndTimeToISO';");
    expect(utilsIndex.source).toContain("export * from './getInitials/getInitials';");
    expect(utilsIndex.source).toContain("export * from './isTarget/isTarget';");
    expect(utilsIndex.source).toContain("export * from './participants';");
  });
});
