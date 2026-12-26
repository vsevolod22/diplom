import type { GitHubScan } from '@/shared/api/scans/githubScanTransport';
import { gitHubTargetMismatch, isGitHubReportState } from './githubComparison';

export type ReportSummary = Pick<GitHubScan, 'scanId' | 'commitUrl' | 'state' | 'createdAt'>;
export type Selection = { baseline: string; candidate: string; invalidLink: boolean };
export type ComparisonVisit = {
  selection: Selection;
  selectedReports: ReportSummary[];
  filter: string;
  confirmed: boolean;
};
export type ReportSide = 'baseline' | 'candidate';

export type ReportIndex = ReadonlyMap<string, ReportSummary>;

export function initialReportSelection(
  selection: Selection,
  fromReport: ReportSummary | undefined,
  summaries: ReportIndex | null,
  complete: boolean,
) {
  const singleSide = !selection.invalidLink && Boolean(selection.baseline) !== Boolean(selection.candidate);
  const linked = fromReport ?? summaries?.get(selection.baseline || selection.candidate);

  return singleSide && linked && isGitHubReportState(linked.state) && complete && summaries
    ? completeLinkedSelection(selection, linked, summaries, Boolean(fromReport))
    : selection;
}

function completeLinkedSelection(
  selection: Selection,
  linkedReport: ReportSummary,
  reports: ReportIndex,
  fromReport: boolean,
): Selection {
  const missingSide = selection.baseline ? 'candidate' : 'baseline';
  const history = [...reports.values()];
  const alternatives = history.filter(
    (report) =>
      report.scanId !== linkedReport.scanId &&
      isGitHubReportState(report.state) &&
      !gitHubTargetMismatch(linkedReport.commitUrl, report.commitUrl),
  );

  if (alternatives.length !== 1) {
    return selection;
  }

  // Only suggest scan order on navigation from a report. A deliberate deep
  // link or a manual selection is authoritative, regardless of scan dates.
  const other = alternatives[0];
  // SQLite stamps can tie within one second. History is ordered by the first
  // scan event, newest first, independently of when each worker finished.
  const delta = Date.parse(other.createdAt) - Date.parse(linkedReport.createdAt);
  const linkedIndex = history.findIndex((report) => report.scanId === linkedReport.scanId);

  if (
    fromReport &&
    (delta < 0 || (delta === 0 && linkedIndex >= 0 && linkedIndex < history.indexOf(other)))
  ) {
    return { ...selection, baseline: other.scanId, candidate: linkedReport.scanId };
  }

  return { ...selection, [missingSide]: other.scanId };
}

export function reportSummary({ scanId, commitUrl, state, createdAt }: ReportSummary): ReportSummary {
  return { scanId, commitUrl, state, createdAt };
}

export const commitMismatchMessage = 'Коммит не совпадает с записью в истории.';

function missingReportMessage({ baseline, candidate }: Selection) {
  if (!baseline && !candidate) {
    return 'Выберите исходный и второй отчёты.';
  }

  if (!baseline) {
    return 'Выберите исходный отчёт.';
  }

  return !candidate ? 'Выберите второй отчёт.' : null;
}

export function resolveReportSelection(
  selection: Selection,
  pinnedReports: ReportSummary[],
  summaries: ReportIndex,
  singleReadyReport: boolean,
) {
  const listedBaseline = summaries.get(selection.baseline);
  const listedCandidate = summaries.get(selection.candidate);
  const baseline = pinnedReports.find(({ scanId }) => scanId === selection.baseline) ?? listedBaseline;
  const candidate = pinnedReports.find(({ scanId }) => scanId === selection.candidate) ?? listedCandidate;
  const identityError =
    (listedBaseline && baseline?.commitUrl !== listedBaseline.commitUrl) ||
    (listedCandidate && candidate?.commitUrl !== listedCandidate.commitUrl);
  const choiceError = identityError
    ? commitMismatchMessage
    : selection.baseline && selection.baseline === selection.candidate
      ? 'Выберите два разных отчёта.'
      : baseline && candidate
        ? gitHubTargetMismatch(baseline.commitUrl, candidate.commitUrl)
        : null;

  const incomplete = !selection.baseline || !selection.candidate;
  const needsAnotherReport = singleReadyReport && incomplete && !choiceError;
  const missingChoice = needsAnotherReport ? null : missingReportMessage(selection);
  const choiceMessage = choiceError ?? missingChoice;
  const missingSide =
    !choiceError && missingChoice && Boolean(selection.baseline) !== Boolean(selection.candidate)
      ? selection.baseline
        ? 'candidate'
        : 'baseline'
      : null;

  return {
    baseline,
    candidate,
    identityError,
    choiceError,
    incomplete,
    needsAnotherReport,
    choiceMessage,
    missingSide,
  } as const;
}

export function swapReports(selection: Selection): Selection {
  return { baseline: selection.candidate, candidate: selection.baseline, invalidLink: false };
}

export function chooseReport(selection: Selection, side: ReportSide, scanId: string): Selection {
  const otherSide = side === 'baseline' ? 'candidate' : 'baseline';

  return scanId && scanId === selection[otherSide]
    ? swapReports(selection)
    : { ...selection, [side]: scanId, invalidLink: false };
}
