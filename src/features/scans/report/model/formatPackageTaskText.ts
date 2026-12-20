import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { identifierLabel } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { reportedFix, type groupVulnerabilityFindings } from './groupVulnerabilityFindings';

type TaskPackage = Pick<
  ReturnType<typeof groupVulnerabilityFindings>[number],
  'name' | 'ecosystem' | 'findings' | 'installedVersions' | 'reportedVersions' | 'withFix'
>;

// Keep report values on one line so they cannot impersonate draft headings or links.
const singleLine = (value: string) =>
  value.replace(/[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu, ' ');

export function packageFindingPath(reportPath: string, findingId: string) {
  return `${reportPath}${scanReportEvidenceHash({ kind: 'vuln', findingId })}`;
}

export function formatPackageTaskText(
  group: TaskPackage,
  target: { digest: string; platform: string },
  reportPath: string,
) {
  const lines = [
    `${reportPath.startsWith('/demo/') ? '[ДЕМО] ' : ''}Черновик задачи по пакету`,
    `Digest: ${target.digest}`,
    `Платформа: ${target.platform}`,
    `Пакет: ${singleLine(group.name)}`,
    `Экосистема: ${group.ecosystem}`,
    'Версии исправления приведены по данным отчёта, а не как рекомендация по обновлению.',
  ];

  if (group.installedVersions.size > 1) {
    lines.push('Установленные версии различаются.');
  }

  if (group.withFix > 0 && group.withFix < group.findings.length) {
    lines.push('Исправление сообщено не для всех находок.');
  }

  if (group.reportedVersions.size > 1) {
    lines.push('Сообщённые версии исправления различаются.');
  }

  for (const finding of group.findings) {
    const fix = reportedFix(finding);
    lines.push(
      '',
      `Запись отчёта: ${singleLine(finding.findingId)}`,
      `${identifierLabel(finding.cveId)}: ${singleLine(finding.cveId)}`,
      `Установленная версия: ${singleLine(finding.installedVersion)}`,
      `Версия исправления по отчёту: ${fix === null ? 'не указана' : singleLine(fix)}`,
    );

    if (finding.advisory?.conflicts.includes('fixedVersion')) {
      lines.push('Источники расходятся в сведениях об исправлении.');
    }

    lines.push(`Открыть находку: ${packageFindingPath(reportPath, finding.findingId)}`);
  }

  return lines.join('\n');
}
