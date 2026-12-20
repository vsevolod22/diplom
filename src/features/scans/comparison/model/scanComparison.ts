import type { Check, Dataset, SbomMetadata, SbomRow, VulnMetadata } from '@/features/saved-report';
import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';
import { coverageLabel } from '@/features/scans/report/outcomeLabel';
import { isCveId } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';
import { diffRows, type RowComparison } from './diffRows';
import type { SavedSeverityEvidence } from './scanSeverityEvidence';

export type { AmbiguousRow, OneSidedRow, PairedRow } from './diffRows';

export type VulnRow = Pick<
  VulnFinding,
  'findingId' | 'cveId' | 'ecosystem' | 'packageName' | 'installedVersion' | 'severity'
> & { severityEvidence?: SavedSeverityEvidence };

export type ScanSnapshot = {
  status: ScanStatus;
  vuln?: Dataset<VulnMetadata, VulnRow>;
  sbom?: Dataset<SbomMetadata, SbomRow>;
  invalidReports: Check[];
  unavailableReports?: Check[];
};

function readFailure(a: ScanSnapshot, b: ScanSnapshot, check: Check) {
  const sides = [];

  if (a.unavailableReports?.includes(check)) {
    sides.push('A');
  }

  if (b.unavailableReports?.includes(check)) {
    sides.push('B');
  }

  if (sides.length === 0) {
    return null;
  }

  if (check === 'sbom') {
    const images = sides.length === 2 ? 'образов A и B' : `образа ${sides[0]}`;

    return `Не загрузились пакеты ${images}.`;
  }

  return `${sides.join(' и ')}: не удалось загрузить список уязвимостей. Повторите сравнение кнопкой «Сравнить».`;
}

export function comparisonReportGap(a: ScanSnapshot, b: ScanSnapshot, check: Check): string | null {
  for (const [side, snapshot] of [
    ['A', a],
    ['B', b],
  ] as const) {
    const coverage = snapshot.status.perCheck?.[check];

    if (coverage?.outcome !== 'checked') {
      const notRequested = !coverage && snapshot.status.checks?.includes(check) === false;
      const reason = notRequested ? 'Категория не запрашивалась' : coverageLabel(coverage);

      return `${side}: ${reason}.`;
    }

    // Older coverage projections can carry a failure reason or error even with a checked outcome.
    if (coverage.reason !== undefined || coverage.errorCode != null) {
      return `${side}: статус «проверено» противоречит сохранённой причине или коду ошибки.`;
    }

    if (!coverage.scannerVersion || !coverage.checksVersion) {
      return `${side}: не сохранена версия сканера или набора проверок и нормализации.`;
    }

    const report = snapshot[check];

    if (!report || snapshot.invalidReports.includes(check)) {
      return `${side}: не удалось подтвердить полный отчёт.`;
    }

    // The reader validates pagination; here verify that the projected rows still match both totals.
    // CVE's total includes TEMP/DLA; SBOM's total counts component rows, not distinct package names.
    const [statusCount, reportCount] =
      check === 'vuln'
        ? [coverage.findingCount, snapshot.vuln?.metadata.findingCount]
        : [coverage.componentCount, snapshot.sbom?.metadata.componentCount];
    const countsMatch = report.rows.length === statusCount && report.rows.length === reportCount;
    const emptyInventory = check === 'sbom' && reportCount === 0;

    if (!countsMatch || emptyInventory) {
      return `${side}: число строк не соответствует полному отчёту.`;
    }
  }

  return null;
}

// The saved check-set version identifies the worker and its normalizers as a bundle.
function commonReason(a: ScanSnapshot, b: ScanSnapshot, check: Check): string | null {
  const targetA = pinnedTarget(a.status);
  const targetB = pinnedTarget(b.status);

  if (!targetA || !targetB) {
    return 'Не подтверждена закреплённая цель одной из проверок.';
  }

  if (targetA.repository !== targetB.repository) {
    return 'Проверки относятся к разным репозиториям.';
  }

  if (targetA.platform !== targetB.platform) {
    return 'Платформы сборок различаются.';
  }

  if (!isSavedScan(a.status) || !isSavedScan(b.status)) {
    return 'Одна из проверок ещё не завершена.';
  }

  const gap = comparisonReportGap(a, b, check);

  if (gap) {
    return gap;
  }

  const left = a.status.perCheck?.[check];
  const right = b.status.perCheck?.[check];
  const sameProfile = a.status.profile === b.status.profile;
  const sameVersions =
    left?.scannerVersion === right?.scannerVersion && left?.checksVersion === right?.checksVersion;

  if (!sameProfile || !sameVersions) {
    return 'Различаются профиль, версия сканера или набор проверок и нормализации.';
  }

  return null;
}

const dbRelease = (db: NonNullable<VulnMetadata['db']>) =>
  JSON.stringify([
    db.schemaVersion,
    db.source,
    db.manifestDigest,
    db.artifactSha256,
    db.metadataSha256,
    db.dbSha256,
  ]);

function sameCveContract(a: VulnMetadata, b: VulnMetadata): boolean {
  if (!('resultContractVersion' in a) || !('resultContractVersion' in b)) {
    return false;
  }

  if (a.resultContractVersion !== b.resultContractVersion) {
    return false;
  }

  return a.dbPolicy.version === b.dbPolicy.version && a.dbPolicy.policy === b.dbPolicy.policy;
}

function cveReason(a: VulnMetadata, b: VulnMetadata, reassessment: boolean) {
  if (!a.db || !b.db) {
    return 'Не сохранена идентичность базы CVE для одной из проверок.';
  }

  const sameRelease = dbRelease(a.db) === dbRelease(b.db);
  const sameManifest = a.db.manifestDigest === b.db.manifestDigest;

  if (sameManifest && !sameRelease) {
    return 'При одинаковом digest релиза хеши базы CVE различаются.';
  }

  if (reassessment && sameRelease) {
    return 'В обоих отчётах использован один релиз базы CVE.';
  }

  if (!reassessment && !sameRelease) {
    return 'Проверки использовали разные релизы базы CVE.';
  }

  if (!sameCveContract(a, b)) {
    return 'Не совпадает или не сохранена версия контракта CVE и политики базы.';
  }

  for (const [side, report] of [
    ['A', a],
    ['B', b],
  ] as const) {
    if (report.os?.outcome !== 'checked') {
      return `${side}: охват ОС не подтверждён (${coverageLabel(report.os)}).`;
    }

    if (report.node?.outcome !== 'checked') {
      return `${side}: охват Node.js не подтверждён (${coverageLabel(report.node)}).`;
    }
  }

  return null;
}

// A finding ID locates evidence within one scan, so it only breaks ties.
const cveComparison: RowComparison<VulnRow> = {
  key: (row) => JSON.stringify([row.cveId, row.ecosystem, row.packageName]),
  value: (row) => JSON.stringify([row.installedVersion, row.severity]),
  evidenceId: (row) => row.findingId,
};

const inventoryComparison: RowComparison<SbomRow> = {
  key: (row) => JSON.stringify([row.ecosystem, row.name]),
  value: (row) => row.version,
};

function comparableCveReports(a: ScanSnapshot, b: ScanSnapshot, reassessment: boolean) {
  const reason = commonReason(a, b, 'vuln');

  if (reason) {
    return { reason };
  }

  if (!a.vuln || !b.vuln) {
    return { reason: 'Нет данных CVE.' };
  }

  const differentBuilds = a.status.digest !== b.status.digest;

  if (reassessment && differentBuilds) {
    return { reason: 'Для переоценки нужен один и тот же digest сборки.' };
  }

  const mismatch = cveReason(a.vuln.metadata, b.vuln.metadata, reassessment);

  if (mismatch) {
    return { reason: mismatch };
  }

  return { before: a.vuln.rows, after: b.vuln.rows };
}

export function canReassessCve(a: ScanSnapshot, b: ScanSnapshot) {
  return comparableCveReports(a, b, true).reason === undefined;
}

function selectCveRows(rows: readonly VulnRow[]) {
  const selected = rows.filter((row) => isCveId(row.cveId));

  return { rows: selected, excluded: rows.length - selected.length };
}

function compareCveRows(a: ScanSnapshot, b: ScanSnapshot, reassessment: boolean) {
  const failure = readFailure(a, b, 'vuln');

  if (failure) {
    return { reason: failure, unavailable: true };
  }

  const reports = comparableCveReports(a, b, reassessment);

  if (reports.reason !== undefined) {
    return { reason: reports.reason };
  }

  const before = selectCveRows(reports.before);
  const after = selectCveRows(reports.after);

  return {
    delta: diffRows(before.rows, after.rows, cveComparison),
    excluded: [before.excluded, after.excluded] as const,
  };
}

export function compareVulnerabilities(a: ScanSnapshot, b: ScanSnapshot) {
  return compareCveRows(a, b, false);
}

export function compareCveReassessment(a: ScanSnapshot, b: ScanSnapshot) {
  return compareCveRows(a, b, true);
}

export function compareInventories(a: ScanSnapshot, b: ScanSnapshot) {
  const failure = readFailure(a, b, 'sbom');

  if (failure) {
    return { reason: failure, unavailable: true };
  }

  const reason = commonReason(a, b, 'sbom');

  if (reason) {
    return { reason };
  }

  if (!a.sbom || !b.sbom) {
    return { reason: 'Нет данных SBOM.' };
  }

  return { delta: diffRows(a.sbom.rows, b.sbom.rows, inventoryComparison) };
}
