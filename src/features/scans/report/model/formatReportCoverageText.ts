import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';
import { scanCheckLabels, scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import { scanChecks } from '@/shared/api/scans/types';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabels, vulnerabilityCoverageLabels } from '../coverageLabels';

export function formatReportCoverageText(status: ScanStatus, demo: boolean): string | null {
  const target = pinnedTarget(status);

  // Export only the platform and digest supported by the saved report contract, not the image reference.
  if (!isSavedScan(status) || target?.platform !== 'linux/amd64') {
    return null;
  }

  const { entries, requested } = scanCheckSnapshot(status);

  if (!requested.length || requested.some((check) => !scanChecks.includes(check))) {
    return null;
  }

  const outcomes: string[] = [];
  const unproven: string[] = [];
  for (const { check, result } of entries) {
    const label = scanCheckLabels[check];

    // Durable progress alone is not a published check result.
    if (!result) {
      unproven.push(label);
      continue;
    }

    outcomes.push(`${label}: ${coverageLabels[result.outcome]}`);

    if (check !== 'vuln' || (result.outcome !== 'checked' && !result.os && !result.node)) {
      continue;
    }

    for (const part of ['os', 'node'] as const) {
      const evidence = result[part];
      const partLabel = vulnerabilityCoverageLabels[part];

      if (evidence) {
        outcomes.push(`${partLabel}: ${coverageLabels[evidence.outcome]}`);
      } else {
        unproven.push(partLabel);
      }
    }

    if (result.node?.outcome !== 'checked') {
      unproven.push('Отсутствие пакетов Node.js');
    }
  }
  const notRequested = scanChecks.filter((check) => !requested.includes(check));

  return [
    `${demo ? '[ДЕМО] ' : ''}Охват проверки · сохранённый отчёт`,
    `Digest: ${target.digest}`,
    `Платформа: ${target.platform}`,
    ...(outcomes.length ? ['', 'Зафиксированные исходы:', ...outcomes] : []),
    ...(unproven.length ? ['', 'Не доказано сохранённым отчётом:', ...unproven] : []),
    ...(notRequested.length
      ? ['', 'Не запрашивалось:', ...notRequested.map((check) => scanCheckLabels[check])]
      : []),
    '',
    '«Выполнено» означает завершение проверки. Отчёт — не гарантия безопасности.',
  ].join('\n');
}
