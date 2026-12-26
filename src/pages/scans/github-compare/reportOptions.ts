import { stateLabels } from '@/features/scans/scanStateLabels';
import { gitHubCommitIdentity, isGitHubReportState } from './githubComparison';
import type { ReportIndex, ReportSummary, Selection, ReportSide } from './reportSelection';

export type ReportOption = { value: string; label: string; sha: string; repository: string };
const selectionDate = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'medium' });
export const reportSides = [
  { side: 'baseline', label: 'Было — исходный отчёт' },
  { side: 'candidate', label: 'Стало — второй отчёт' },
] as const;

function historyOption(scan: ReportSummary): ReportOption {
  const { repository, sha } = gitHubCommitIdentity(scan.commitUrl);
  const date = selectionDate.format(new Date(scan.createdAt));

  return {
    value: scan.scanId,
    sha,
    repository,
    label: `${sha} · ${repository} · ${stateLabels[scan.state]} · проверка от ${date}`,
  };
}

export function historyOptions(summaries: ReportIndex | null, fromReport?: ReportSummary) {
  const options = [...(summaries?.values() ?? [])]
    .filter((scan) => isGitHubReportState(scan.state) && scan.scanId !== fromReport?.scanId)
    .map(historyOption);

  if (fromReport) {
    options.unshift(historyOption(fromReport));
  }

  const counts = new Map<string, number>();
  for (const { label } of options) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return options.map((option) =>
    counts.get(option.label) === 1 ? option : { ...option, label: `${option.label} · ${option.value}` },
  );
}

export function reportChoices(
  reportOptions: ReportOption[],
  verifiedSummaries: ReportSummary[],
  selection: Selection,
  filter: string,
  singleReadyReport: boolean,
) {
  const normalizedFilter = filter.trim().toLowerCase();
  const knownOptions = [
    ...reportOptions,
    ...verifiedSummaries
      .filter(({ scanId }) => !reportOptions.some(({ value }) => value === scanId))
      .map(historyOption),
  ];
  const linkedOptions = [...new Set([selection.baseline, selection.candidate])]
    .filter((scanId) => scanId && !knownOptions.some(({ value }) => value === scanId))
    .sort()
    .map((scanId) => ({ value: scanId, label: `Отчёт по ссылке · ${scanId}` }));
  const allOptions = [...knownOptions, ...linkedOptions];
  const visibleOptions = allOptions.filter((option) => option.label.toLowerCase().includes(normalizedFilter));
  const singleValue = singleReadyReport ? reportOptions[0]?.value : undefined;

  function choiceFor(side: ReportSide, report: ReportSummary | undefined) {
    const value = selection[side];
    const otherValue = selection[side === 'baseline' ? 'candidate' : 'baseline'];
    const singleTakenByOther = Boolean(otherValue && singleValue === otherValue);
    const singleBlockedOnCandidate =
      side === 'candidate' && Boolean(singleValue) && !selection.baseline && !selection.candidate;
    const availableOptions =
      singleValue && (singleTakenByOther || singleBlockedOnCandidate)
        ? visibleOptions.filter((option) => option.value !== singleValue)
        : visibleOptions;
    const options = [{ value: '', label: 'Выберите отчёт' }, ...availableOptions].map((option) => ({
      ...option,
      label:
        otherValue && option.value === otherValue && otherValue !== value
          ? `${option.label} · поменять местами`
          : option.label,
    }));

    if (value && !options.some((option) => option.value === value)) {
      const selected = allOptions.find((option) => option.value === value);

      if (selected) {
        options.push(selected);
      }
    }

    return { value, options, ...selectedCommit(report, value, knownOptions, options) };
  }

  return {
    choiceFor,
    showSearch: knownOptions.length > 2 || Boolean(filter),
    noMatches: Boolean(normalizedFilter) && visibleOptions.length === 0,
  };
}

function selectedCommit(
  report: ReportSummary | undefined,
  value: string,
  knownOptions: ReportOption[],
  options: { value: string; label: string }[],
) {
  const identity = report && gitHubCommitIdentity(report.commitUrl);
  const shortSha = identity?.sha.slice(0, 12);
  const ambiguous =
    shortSha && knownOptions.some((option) => option.value !== value && option.sha.startsWith(shortSha));
  const sharedSha =
    identity &&
    ambiguous &&
    knownOptions.some((option) => option.sha === identity.sha && option.repository !== identity.repository);
  const selectedLabel =
    identity && sharedSha
      ? `${identity.repository} · ${shortSha}`
      : identity && !ambiguous
        ? `${shortSha} · ${identity.repository}`
        : options.find((option) => option.value === value)?.label;

  return {
    selectedLabel,
    sharedSha,
    title: identity && sharedSha ? `${identity.repository} · ${identity.sha}` : identity?.sha,
  };
}
