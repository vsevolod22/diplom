import type { ShareProvider } from '../model/hooks/useShareMeetingExport';
import type { ExportFormState, ExportTab } from './ExportInsightsDialog.types';

export const tabTriggerClass =
  'h-auto rounded-none border-b-2 border-transparent bg-transparent px-0 pb-2 pt-0 text-base font-medium text-text-secondary transition-colors data-[state=active]:border-text-tertiary data-[state=active]:text-text-tertiary';

export const providersByTab: Record<ExportTab, ShareProvider[]> = {
  summary: ['CONFLUENCE'],
  transcript: ['CONFLUENCE'],
  todo: ['JIRA', 'YANDEX_TRACKER'],
};

export const providerLabel: Record<ShareProvider, string> = {
  CONFLUENCE: 'Confluence',
  JIRA: 'Jira',
  YANDEX_TRACKER: 'Yandex Tracker',
};

export const buildInitialForm = (
  tab: ExportTab,
  meetingTitle?: string | null,
  meetingUrl?: string | null,
): ExportFormState => ({
  provider: providersByTab[tab][0],
  title: meetingTitle ?? '',
  targetUrl: meetingUrl ?? '',
});
