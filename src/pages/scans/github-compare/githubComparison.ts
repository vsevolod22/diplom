import {
  GitHubScanHttpError,
  type GitHubScan,
  type GitHubScanTransport,
  type GitHubSourceReport,
} from '@/shared/api/scans/githubScanTransport';

type ReportReference = { scanId: string; commitUrl?: string };
export type SavedGitHubReport = GitHubScan & { report: GitHubSourceReport };
export type GitHubReportPair = { baseline: SavedGitHubReport; candidate: SavedGitHubReport };

export class GitHubComparisonError extends Error {}

export const gitHubComparisonDate = new Intl.DateTimeFormat('ru', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function gitHubCommitIdentity(commitUrl: string) {
  // The repository itself can be called "commit". The transport validates the URL grammar.
  const marker = commitUrl.lastIndexOf('/commit/');

  return {
    repository: commitUrl.slice('https://github.com/'.length, marker),
    sha: commitUrl.slice(marker + '/commit/'.length),
  };
}

export function isGitHubReportState(state: GitHubScan['state']) {
  return state === 'completed' || state === 'partial';
}

export function gitHubTargetMismatch(baselineUrl: string, candidateUrl: string) {
  const baseline = gitHubCommitIdentity(baselineUrl);
  const candidate = gitHubCommitIdentity(candidateUrl);

  if (baseline.repository !== candidate.repository) {
    return 'Выберите отчёты одного репозитория.';
  }

  if (baseline.sha === candidate.sha) {
    return 'Выберите отчёты по двум разным коммитам.';
  }

  return null;
}

async function loadReport(
  transport: GitHubScanTransport,
  reference: ReportReference,
  label: string,
  signal: AbortSignal,
): Promise<SavedGitHubReport> {
  const scan = await transport.get(reference.scanId, signal).catch((error: unknown) => {
    if (error instanceof GitHubScanHttpError && (error.status === 404 || error.status === 403)) {
      throw new GitHubComparisonError(`${label} недоступен. Выберите другой.`);
    }

    throw error;
  });

  // The transport binds the report and scan ID to the response. Also check the target seen in history.
  if (reference.commitUrl !== undefined && reference.commitUrl !== scan.commitUrl) {
    throw new GitHubComparisonError('Коммит не совпадает с записью в истории.');
  }

  if (!isGitHubReportState(scan.state) || !scan.report) {
    throw new GitHubComparisonError('Один из отчётов ещё не готов или недоступен.');
  }

  return { ...scan, report: scan.report };
}

export async function loadGitHubComparison(
  transport: GitHubScanTransport,
  baselineReference: ReportReference,
  candidateReference: ReportReference,
  signal: AbortSignal,
): Promise<GitHubReportPair> {
  const [baseline, candidate] = await Promise.all([
    loadReport(transport, baselineReference, 'Исходный отчёт', signal),
    loadReport(transport, candidateReference, 'Второй отчёт', signal),
  ]);
  const mismatch = gitHubTargetMismatch(baseline.commitUrl, candidate.commitUrl);

  if (mismatch) {
    throw new GitHubComparisonError(mismatch);
  }

  return { baseline, candidate };
}

type ReportSide = keyof GitHubReportPair;
type Vulnerability = GitHubSourceReport['vulnerabilities']['findings'][number];

export type FindingMatch<Finding> = {
  key: string;
  baseline: Finding[];
  candidate: Finding[];
};

function matchFindings<Finding>(
  baseline: Finding[],
  candidate: Finding[],
  keyOf: (finding: Finding, side: ReportSide) => string,
) {
  const matches = new Map<string, FindingMatch<Finding>>();
  function add(findings: Finding[], side: ReportSide) {
    for (const finding of findings) {
      const key = keyOf(finding, side);
      const match: FindingMatch<Finding> = matches.get(key) ?? { key, baseline: [], candidate: [] };
      match[side].push(finding);
      matches.set(key, match);
    }
  }

  add(baseline, 'baseline');
  add(candidate, 'candidate');

  const inBoth: FindingMatch<Finding>[] = [];
  const onlyBaseline: FindingMatch<Finding>[] = [];
  const onlyCandidate: FindingMatch<Finding>[] = [];
  for (const match of matches.values()) {
    if (match.baseline.length === 0) {
      onlyCandidate.push(match);
    } else if (match.candidate.length === 0) {
      onlyBaseline.push(match);
    } else {
      inBoth.push(match);
    }
  }

  return { inBoth, onlyBaseline, onlyCandidate };
}

export function commonDatabaseDate(baseline: GitHubSourceReport, candidate: GitHubSourceReport) {
  const before = baseline.vulnerabilities.dbUpdatedAt;
  const after = candidate.vulnerabilities.dbUpdatedAt;
  // UTC timestamps may have up to nine fractional digits. Date would discard sub-milliseconds.
  const normalize = (date: string) =>
    date.replace(/(?:\.(\d+))?Z$/, (_, digits = '') => `.${digits.padEnd(9, '0')}Z`);

  return before && after && normalize(before) === normalize(after) ? before : null;
}

function vulnerabilityCoverageGap(baseline: GitHubSourceReport, candidate: GitHubSourceReport) {
  if (baseline.omittedFiles > 0 || candidate.omittedFiles > 0) {
    return 'В одном из архивов есть пропущенные файлы.';
  }

  const bothChecked = [baseline, candidate].every(
    (report) =>
      report.dependencies.outcome === 'checked' &&
      report.dependencies.lockfiles.length > 0 &&
      report.vulnerabilities.outcome === 'checked',
  );

  if (!bothChecked) {
    return 'Проверка зависимостей или уязвимостей выполнена не полностью.';
  }

  if (!commonDatabaseDate(baseline, candidate)) {
    return 'Дата обновления базы уязвимостей различается или неизвестна.';
  }

  return null;
}

function packageKey(manifest: string, name: string) {
  return JSON.stringify([manifest, name]);
}

export type ConfirmedFix = FindingMatch<Vulnerability> & { fixedVersion: string };
export type VulnerabilitySeverity = Vulnerability['severity'];

const severityOrder: readonly VulnerabilitySeverity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'];

// Severity belongs to each matched group, not to the advisory ID alone.
export function compareMatchSeverities(match: FindingMatch<Vulnerability>) {
  const present = (findings: Vulnerability[]) => {
    const values = new Set<VulnerabilitySeverity>(findings.map((item) => item.severity ?? 'UNKNOWN'));

    return severityOrder.filter((severity) => values.has(severity));
  };
  const baseline = present(match.baseline);
  const candidate = present(match.candidate);
  const differs =
    baseline.length > 0 &&
    candidate.length > 0 &&
    (baseline.length !== candidate.length || baseline.some((severity) => !candidate.includes(severity)));

  return { baseline, candidate, differs };
}

// A secondary view only. Never infer a fix or a package move from a shared ID.
export function commonAdvisories(baseline: GitHubSourceReport, candidate: GitHubSourceReport) {
  return matchFindings(baseline.vulnerabilities.findings, candidate.vulnerabilities.findings, (item) =>
    item.id.toUpperCase(),
  ).inBoth;
}

export function advisoryPathsDiffer(match: FindingMatch<Vulnerability>) {
  const before = new Set(match.baseline.map((item) => item.manifest));
  const after = new Set(match.candidate.map((item) => item.manifest));

  return before.size !== after.size || [...before].some((path) => !after.has(path));
}

export function compareGitHubVulnerabilities(baseline: GitHubSourceReport, candidate: GitHubSourceReport) {
  const matches = matchFindings(
    baseline.vulnerabilities.findings,
    candidate.vulnerabilities.findings,
    (item) => JSON.stringify([item.manifest, item.id.toUpperCase(), item.packageName]),
  );
  const coverageGap = vulnerabilityCoverageGap(baseline, candidate);
  const fixed: ConfirmedFix[] = [];

  if (coverageGap) {
    return { ...matches, coverageGap, fixed };
  }

  const candidateVersions = new Map<string, Set<string>>();
  for (const item of candidate.dependencies.packages) {
    const key = packageKey(item.manifest, item.name);
    const versions = candidateVersions.get(key) ?? new Set<string>();
    versions.add(item.version);
    candidateVersions.set(key, versions);
  }

  // Require positive evidence in the same manifest: the candidate lists the published
  // fixed version (including a published alternative) and no other version of that package.
  const onlyBaseline = matches.onlyBaseline.filter((match) => {
    const { manifest, packageName } = match.baseline[0];
    const versions = candidateVersions.get(packageKey(manifest, packageName));

    if (versions?.size !== 1) {
      return true;
    }

    const [fixedVersion] = versions;

    if (
      match.baseline.some(
        (item) =>
          item.installedVersion === fixedVersion ||
          (item.fixedVersion !== fixedVersion && !item.fixedVersions?.includes(fixedVersion)),
      )
    ) {
      return true;
    }

    fixed.push({ ...match, fixedVersion });

    return false;
  });

  return { ...matches, onlyBaseline, coverageGap, fixed };
}

const STATIC_FILE_REFERENCE = /^git-file-[a-f0-9]{64}$/;

export function opaqueFileReference(path: string | null) {
  return path && STATIC_FILE_REFERENCE.test(path) ? path : null;
}

export function compareGitHubStaticFacts(
  baseline: GitHubSourceReport,
  candidate: GitHubSourceReport,
  section: 'configuration' | 'secrets',
) {
  const matches = matchFindings(baseline[section].findings, candidate[section].findings, (item, side) =>
    JSON.stringify([item.ruleId, opaqueFileReference(item.path) ?? side]),
  );
  const coverageKnown = [baseline, candidate].every(
    (report) =>
      report.omittedFiles === 0 &&
      report[section].outcome === 'checked' &&
      report[section].findings.every((item) => opaqueFileReference(item.path) !== null),
  );

  return { ...matches, coverageKnown };
}
