import type { GitHubStaticCheck } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { emptyFilters, type AdvisoryFilters, type AdvisoryIndex } from './reportFilters';

export const PAGE_SIZE = 20;
export const reportStages = ['dependencies', 'vulnerabilities', 'secrets', 'configuration'] as const;
export const reportTabs = ['summary', ...reportStages] as const;
export type ReportStage = (typeof reportStages)[number];
export type StageTab = (typeof reportTabs)[number];

export const stageHeadingIds: Record<StageTab, string> = {
  summary: 'github-report-coverage',
  dependencies: 'github-report-dependencies',
  vulnerabilities: 'github-report-vulnerabilities',
  secrets: 'github-report-secrets',
  configuration: 'github-report-configuration',
};
export const tabLabels: Record<StageTab, string> = {
  summary: 'Сводка',
  dependencies: 'Зависимости',
  vulnerabilities: 'Уязвимости',
  secrets: 'Секреты',
  configuration: 'Конфигурация',
};
export const fragmentTabs: Record<string, StageTab> = Object.fromEntries(
  reportTabs.map((tab) => [stageHeadingIds[tab], tab] as const),
);

export type FindingReveal = { index: number; check?: GitHubStaticCheck };
export type GitHubReportVisit = {
  filters: AdvisoryFilters;
  page: number;
  activeTab: StageTab;
  dependencies: { search: string; page: number };
  secrets: number;
  configuration: number;
};

export function newReportVisit(): GitHubReportVisit {
  return {
    filters: emptyFilters,
    page: 0,
    activeTab: 'summary',
    dependencies: { search: '', page: 0 },
    secrets: 0,
    configuration: 0,
  };
}

export function visitForFinding(
  view: GitHubReportVisit,
  reveal: FindingReveal | null,
  report: GitHubSourceReport,
  ranked: AdvisoryIndex['ranked'],
): GitHubReportVisit {
  if (!reveal) {
    return { ...view };
  }

  const { check, index } = reveal;

  if (check) {
    return {
      ...view,
      activeTab: check,
      ...(report[check].findings[index] ? { [check]: Math.floor(index / PAGE_SIZE) } : {}),
    };
  }

  const position = ranked.findIndex(({ originalIndex }) => originalIndex === index);

  return {
    ...view,
    activeTab: 'vulnerabilities',
    ...(position >= 0 ? { filters: emptyFilters, page: Math.floor(position / PAGE_SIZE) } : {}),
  };
}
