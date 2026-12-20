import { reportCheckReason } from '@/features/scans/report/coverageLabels';
import { scanCheckLabels, scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { GitHubScan } from '@/shared/api/scans/githubScanTransport';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

const githubFailures: Record<NonNullable<GitHubScan['failureCode']>, string> = {
  GITHUB_NOT_FOUND: 'Коммит недоступен.',
  GITHUB_UNAVAILABLE: 'GitHub не ответил на запрос архива.',
  GITHUB_RATE_LIMITED: 'GitHub ограничил загрузку архивов.',
  GITHUB_ARCHIVE_UNSUPPORTED: 'Архив слишком большой или не поддерживается.',
  SOURCE_SCAN_FAILED: 'Не удалось проанализировать коммит.',
};

const githubChecks = {
  dependencies: 'зависимости',
  vulnerabilities: 'уязвимости',
  secrets: 'секреты',
  configuration: 'конфигурация',
} as const;

export function githubNoticeDetail(scan: GitHubScan) {
  if (scan.state === 'failed' && scan.failureCode) {
    return githubFailures[scan.failureCode];
  }

  if (scan.state !== 'partial' || !scan.report) {
    return;
  }

  const { report } = scan;
  const incomplete = (Object.keys(githubChecks) as (keyof typeof githubChecks)[])
    .filter((key) => report[key]?.outcome && report[key].outcome !== 'checked')
    .map((key) => githubChecks[key]);

  return (
    [
      incomplete.length ? `Без полного результата: ${incomplete.join(', ')}.` : '',
      report.omittedFiles > 0 ? `Файлов вне анализа: ${report.omittedFiles}.` : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined
  );
}

export function imageNoticeDetail(scan: ScanStatus) {
  if (scan.state !== 'partial' && scan.state !== 'failed') {
    return;
  }

  const checks = scanCheckSnapshot(scan);

  if (!checks.known) {
    return;
  }

  const incomplete = checks.entries.flatMap(({ check, outcome, result }) => {
    if (outcome === 'checked') {
      return [];
    }

    const reason = reportCheckReason(result?.reason ?? result?.errorCode, result?.failureDetail);

    return [reason ? `${scanCheckLabels[check]} — ${reason.label}` : scanCheckLabels[check]];
  });

  if (incomplete.length) {
    return `Без полного результата: ${incomplete.join('; ')}.`;
  }
}
