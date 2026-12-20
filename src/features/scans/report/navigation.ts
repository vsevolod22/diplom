import {
  reportSourceFocusId,
  reportSourceTargets,
  type ReportSourceCategory,
} from '@/features/report-sources/navigation';
import { summaryFragmentId } from '@/features/report-summary/navigation';

export const reportTabs = [
  { id: 'findings', label: 'Находки и исправления' },
  { id: 'coverage', label: 'Что проверено' },
  { id: 'ai', label: 'Объяснение ИИ' },
] as const;
export type ReportTab = (typeof reportTabs)[number]['id'];

export const reportCoverageIds = {
  disclosure: 'scan-a1-coverage',
  heading: 'report-coverage-heading',
} as const;

export function reportAnchor(
  hash: string,
): { tab: ReportTab; focusId?: string; category?: ReportSourceCategory } | null {
  const tab = reportTabs.find(({ id }) => hash === `#scan-tab-${id}`);

  if (tab) {
    return { tab: tab.id };
  }

  const id = hash.slice(1);

  if (id === 'scan-a1-ai') {
    return { tab: 'ai', focusId: id };
  }

  // The summary owns its async targets so report-level navigation never moves focus to them.
  if (summaryFragmentId(hash)) {
    return { tab: 'ai' };
  }

  if (id === reportCoverageIds.disclosure || id === reportCoverageIds.heading) {
    return { tab: 'coverage', focusId: id };
  }

  for (const category of ['all', 'vuln', 'secret', 'config'] as const) {
    const target = reportSourceTargets[category];
    const focusId = reportSourceFocusId(category);

    if (id === target || id === focusId) {
      return { tab: 'findings', focusId, category };
    }
  }

  return null;
}

export function filterForReportSource(category: ReportSourceCategory, demo: boolean) {
  if (category === 'vuln') {
    return demo ? 'vulnerability' : 'cve';
  }

  return category === 'secret' ? 'secret' : 'all';
}
