import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import type { ImpactGroups, ImpactRow } from './scanPackageImpactModel';

export function impactSummary(groups: ImpactGroups, count: number, stale: boolean) {
  if (stale) {
    return 'История изменилась. Ниже прошлый результат. Нажмите «Проверить пакет» ещё раз.';
  }

  return count
    ? `Проверено SBOM: ${groups.found.length + groups.absent.length} из ${count}.`
    : 'В загруженной истории нет закреплённых пар для проверки. Поиск по SBOM не выполнялся.';
}

export function impactReportLinks({ target, lookup, canLink }: ImpactRow, demo: boolean) {
  const report =
    canLink && target.scanId ? `${demo ? '/demo' : ''}/scans/${encodeURIComponent(target.scanId)}` : null;
  const versions =
    report && lookup?.kind === 'verified'
      ? lookup.versions.map((row) => ({
          version: row.version,
          to: `${report}${scanReportEvidenceHash({ kind: 'sbom', row })}`,
        }))
      : [];

  return { report, versions };
}

export function shortImage(image: string) {
  return image
    .replace(/^registry-1\.docker\.io\//, '')
    .replace(/@sha256:([a-f0-9]{10})[a-f0-9]{54}$/, ' · $1…');
}

export function unavailableReason({ target, lookup, canLink }: ImpactRow, demo: boolean) {
  if (!lookup) {
    if (demo && !target.hasHistory) {
      return 'В учебном наборе нет этой сборки для указанной платформы.';
    }

    return target.hasHistory
      ? 'Для этой цели в загруженной истории есть только незавершённые проверки.'
      : 'В загруженной истории нет записи с этим образом, digest и платформой.';
  }

  if (lookup.kind === 'verified') {
    return null;
  }

  switch (lookup.reason) {
    case 'not-found':
      return 'Выбранная запись недоступна.';
    case 'not-checked':
      return canLink
        ? 'У последней терминальной записи нет подтверждённой проверки SBOM.'
        : 'Выбранная запись больше не подтверждена как завершённая.';
    case 'unconfirmed':
      return 'Не удалось прочитать или подтвердить SBOM последней терминальной записи.';
  }
}
