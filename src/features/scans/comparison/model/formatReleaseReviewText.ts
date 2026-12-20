import { scanWorkspacePaths } from '@/features/scans/navigation';
import type { ScanSnapshot } from './scanComparison';
import type { ReleaseDecision } from './scanReleasePolicy';

export const releaseReviewRuleTitles = {
  cve: 'Новые CVE HIGH/CRITICAL',
  user: 'Переход USER на root',
  coverage: 'Обязательный охват',
} as const;

function matchesReportPath(path: string, scanId: string, demo: boolean) {
  const routes = scanWorkspacePaths(demo);

  return (
    /^[A-Za-z0-9_-]+$/.test(scanId) &&
    path === `${routes.list}/${scanId}` &&
    !Object.values(routes).some((route) => route === path)
  );
}

export function formatReleaseReviewText(
  {
    decision,
    snapshots: [{ status: a }, { status: b }],
    reports,
  }: {
    decision: ReleaseDecision;
    snapshots: readonly [ScanSnapshot, ScanSnapshot];
    reports: Readonly<Record<'A' | 'B', string>>;
  },
  origin: string,
): string | null {
  const matchesPair = (demo: boolean) =>
    matchesReportPath(reports.A, a.scanId, demo) && matchesReportPath(reports.B, b.scanId, demo);
  const demo = matchesPair(true);

  if (!demo && !matchesPair(false)) {
    return null;
  }

  if (!a.digest || !b.digest || !a.platform || !b.platform) {
    return null;
  }

  return [
    `${demo ? '[ДЕМО] ' : ''}Сводка проверки релиза: ${decision.outcome}`,
    `Политика: ${decision.policyVersion}`,
    `A: ${a.digest} (${a.platform})`,
    `Отчёт A: ${origin}${reports.A}`,
    `B: ${b.digest} (${b.platform})`,
    `Отчёт B: ${origin}${reports.B}`,
    '',
    `${releaseReviewRuleTitles.cve}: ${decision.cve.outcome} — ${decision.cve.reason}`,
    `${releaseReviewRuleTitles.user}: ${decision.user.outcome} — ${decision.user.reason}`,
    `${releaseReviewRuleTitles.coverage}: ${decision.coverage.outcome} — ${decision.coverage.reason}`,
    '',
    'Это сводка трёх проверок, а не допуск релиза.',
  ].join('\n');
}
