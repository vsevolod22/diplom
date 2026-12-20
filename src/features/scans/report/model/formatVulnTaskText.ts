import { identifierLabel } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { VulnFinding } from '@/shared/api/scans/scanTransport';

type TaskFinding = Pick<
  VulnFinding,
  'cveId' | 'packageName' | 'installedVersion' | 'fixedVersion' | 'advisory' | 'severitySources'
>;

export function formatVulnTaskText(finding: TaskFinding): string {
  const { cveId, packageName, installedVersion, fixedVersion, advisory, severitySources } = finding;
  const lines = [
    `${identifierLabel(cveId)}: ${cveId}`,
    `Пакет: ${packageName}`,
    `Установленная версия: ${installedVersion}`,
    fixedVersion ? `Исправление по отчёту: ${fixedVersion}` : 'Сведений об исправлении нет.',
  ];

  if (fixedVersion && advisory?.conflicts.includes('fixedVersion')) {
    lines.push('Источники расходятся в сведениях об исправлении.');
  }

  const fixSources = new Set<string>();

  if (fixedVersion && advisory?.state === 'available') {
    for (const assessment of advisory.assessments) {
      if (assessment.source !== 'unknown' && assessment.fixedVersion === fixedVersion) {
        fixSources.add(assessment.source);
      }
    }
  }

  if (fixSources.size > 0) {
    lines.push(`Источники с таким исправлением в отчёте: ${[...fixSources].join(', ')}`);
  } else {
    const assessmentSources = severitySources?.filter((source) => source !== 'unknown');

    if (assessmentSources?.length) {
      lines.push(`Источники оценки опасности в отчёте: ${assessmentSources.join(', ')}`);
    }
  }

  return lines.join('\n');
}
