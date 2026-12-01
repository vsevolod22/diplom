import { isCveId } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { ScanSbom, ScanStatus, ScanVuln, VulnFinding } from '@/shared/api/scans/scanTransport';
import type { SavedSeverityEvidence } from './scanSeverityEvidence';

export type Check = 'vuln' | 'sbom';
export type CheckStatus = NonNullable<NonNullable<ScanStatus['perCheck']>[Check]>;
export type CheckedVuln = Extract<ScanVuln, { outcome: 'checked' }>;
export type CheckedSbom = Extract<ScanSbom, { outcome: 'checked' }>;
export type VulnRow = Pick<
  VulnFinding,
  'findingId' | 'cveId' | 'ecosystem' | 'packageName' | 'installedVersion' | 'severity'
> & { severityEvidence?: SavedSeverityEvidence };
export type SbomRow = CheckedSbom['components'][number];
type WithoutVulnRows<T> = T extends CheckedVuln ? Omit<T, 'findings' | 'page' | 'nextCursor'> : never;
export type VulnMetadata = WithoutVulnRows<CheckedVuln>;
export type SbomMetadata = Omit<CheckedSbom, 'components' | 'page' | 'nextCursor'>;
export type Dataset<Metadata, Row> = { metadata: Metadata; rows: Row[] };
export type ScanSnapshot = {
  status: ScanStatus;
  vuln?: Dataset<VulnMetadata, VulnRow>;
  sbom?: Dataset<SbomMetadata, SbomRow>;
  invalidReports: Check[];
};

export const isSavedScan = (status: ScanStatus) =>
  ['completed', 'partial', 'failed', 'cancelled'].includes(status.state);

export function pinnedTarget(status: ScanStatus) {
  const { digest, platform, imageReference } = status;
  if (
    !digest ||
    !/^sha256:[a-f0-9]{64}$/.test(digest) ||
    !platform ||
    !imageReference?.endsWith(`@${digest}`)
  )
    return null;
  return { digest, platform, image: imageReference, repository: imageReference.slice(0, -digest.length - 1) };
}

export function coverageLabel(
  coverage?: { outcome: string; reason?: string; errorCode?: string | null } | null,
) {
  if (!coverage) return 'Неизвестно';
  if (coverage.outcome === 'checked') return 'Проверено';
  const labels: Record<string, string> = {
    failed: 'Не выполнено',
    unsupported: 'Не поддерживается',
    skipped: 'Пропущено',
    not_authorized: 'Нет доступа',
  };
  const state = labels[coverage.outcome] ?? 'Неизвестно';
  const detail = coverage.reason ?? coverage.errorCode;
  return detail ? `${state} (${detail})` : state;
}

// For archive reports the saved check-set version identifies the worker and its normalizers as a bundle.
// The standalone projection has no such marker. Do not infer it from the scanner version or a target/tag.
function commonReason(a: ScanSnapshot, b: ScanSnapshot, check: Check): string | null {
  const targetA = pinnedTarget(a.status);
  const targetB = pinnedTarget(b.status);
  if (!targetA || !targetB) return 'Не подтверждена закреплённая цель одной из проверок.';
  if (targetA.repository !== targetB.repository) return 'Проверки относятся к разным репозиториям.';
  if (targetA.platform !== targetB.platform) return 'Платформы сборок различаются.';
  if (!isSavedScan(a.status) || !isSavedScan(b.status)) return 'Одна из проверок ещё не завершена.';
  for (const [side, snapshot] of [
    ['A', a],
    ['B', b],
  ] as const) {
    const coverage = snapshot.status.perCheck?.[check];
    if (coverage?.outcome !== 'checked') {
      return `${side}: ${!coverage && snapshot.status.checks && !snapshot.status.checks.includes(check) ? 'Категория не запрашивалась' : coverageLabel(coverage)}.`;
    }
    if (!coverage.scannerVersion || !coverage.checksVersion) {
      return `${side}: не сохранена версия сканера или набора проверок и нормализации.`;
    }
    if (snapshot.invalidReports.includes(check) || !snapshot[check]) {
      return `${side}: не удалось подтвердить полный отчёт. Повторите загрузку.`;
    }
  }
  const left = a.status.perCheck?.[check];
  const right = b.status.perCheck?.[check];
  if (
    a.status.profile !== b.status.profile ||
    left?.scannerVersion !== right?.scannerVersion ||
    left?.checksVersion !== right?.checksVersion
  ) {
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

function cveReason(a: VulnMetadata, b: VulnMetadata, reassessment: boolean) {
  if (!a.db || !b.db) return 'Не сохранена идентичность базы CVE для одной из проверок.';
  const sameRelease = dbRelease(a.db) === dbRelease(b.db);
  if (a.db.manifestDigest === b.db.manifestDigest && !sameRelease) {
    return 'При одинаковом digest релиза хеши базы CVE различаются.';
  }
  if (reassessment && sameRelease) return 'В обоих отчётах использован один релиз базы CVE.';
  if (!reassessment && !sameRelease) return 'Проверки использовали разные релизы базы CVE.';
  if (
    !('resultContractVersion' in a) ||
    !('resultContractVersion' in b) ||
    a.resultContractVersion !== b.resultContractVersion ||
    a.dbPolicy.version !== b.dbPolicy.version ||
    a.dbPolicy.policy !== b.dbPolicy.policy
  ) {
    return 'Не совпадает или не сохранена версия контракта CVE и политики базы.';
  }
  for (const [side, report] of [
    ['A', a],
    ['B', b],
  ] as const) {
    if (report.os?.outcome !== 'checked')
      return `${side}: охват ОС не подтверждён (${coverageLabel(report.os)}).`;
    if (report.node?.outcome !== 'checked')
      return `${side}: охват Node.js не подтверждён (${coverageLabel(report.node)}).`;
  }
  return null;
}

const ascii = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export type PairedRow<T> = { key: string; before: T; after: T };
export type OneSidedRow<T> = { key: string; row: T };
export type AmbiguousRow<T> = { key: string; before: T[]; after: T[] };
function diff<T>(
  a: readonly T[],
  b: readonly T[],
  keyOf: (row: T) => string,
  fields: (row: T) => string,
  evidenceId?: (row: T) => string,
) {
  const groups = new Map<string, AmbiguousRow<T>>();
  const add = (rows: readonly T[], side: 'before' | 'after') => {
    for (const row of rows) {
      const key = keyOf(row);
      let group = groups.get(key);
      if (!group) {
        group = { key, before: [], after: [] };
        groups.set(key, group);
      }
      group[side].push(row);
    }
  };
  add(a, 'before');
  add(b, 'after');

  const added: OneSidedRow<T>[] = [];
  const removed: OneSidedRow<T>[] = [];
  const changed: PairedRow<T>[] = [];
  const unchanged: PairedRow<T>[] = [];
  const ambiguous: AmbiguousRow<T>[] = [];
  for (const group of [...groups.values()].sort((left, right) => ascii(left.key, right.key))) {
    const { key, before, after } = group;
    if (before.length > 1 || after.length > 1) {
      const order = (left: T, right: T) =>
        ascii(fields(left), fields(right)) || (evidenceId ? ascii(evidenceId(left), evidenceId(right)) : 0);
      ambiguous.push({ key, before: before.sort(order), after: after.sort(order) });
    } else if (!before.length) added.push({ key, row: after[0] });
    else if (!after.length) removed.push({ key, row: before[0] });
    else
      (fields(before[0]) === fields(after[0]) ? unchanged : changed).push({
        key,
        before: before[0],
        after: after[0],
      });
  }
  return { added, removed, changed, unchanged, ambiguous };
}

function comparisonCveReason(a: ScanSnapshot, b: ScanSnapshot, reassessment: boolean) {
  const reason = commonReason(a, b, 'vuln');
  if (reason || !a.vuln || !b.vuln) return reason ?? 'Нет данных CVE.';
  if (reassessment && a.status.digest !== b.status.digest)
    return 'Для переоценки нужен один и тот же digest сборки.';
  return cveReason(a.vuln.metadata, b.vuln.metadata, reassessment);
}

export function canReassessCve(a: ScanSnapshot, b: ScanSnapshot) {
  return comparisonCveReason(a, b, true) === null;
}

// One-image finding IDs locate source evidence, not the package across two reports.
function compareCveRows(a: ScanSnapshot, b: ScanSnapshot, reassessment: boolean) {
  const reason = comparisonCveReason(a, b, reassessment);
  if (reason || !a.vuln || !b.vuln) return { reason: reason ?? 'Нет данных CVE.' };
  const before = a.vuln.rows.filter((row) => isCveId(row.cveId));
  const after = b.vuln.rows.filter((row) => isCveId(row.cveId));
  return {
    delta: diff(
      before,
      after,
      (row) => JSON.stringify([row.cveId, row.ecosystem, row.packageName]),
      (row) => JSON.stringify([row.installedVersion, row.severity]),
      (row) => row.findingId,
    ),
    excluded: [a.vuln.rows.length - before.length, b.vuln.rows.length - after.length] as const,
  };
}

export function compareVulnerabilities(a: ScanSnapshot, b: ScanSnapshot) {
  return compareCveRows(a, b, false);
}

export function compareCveReassessment(a: ScanSnapshot, b: ScanSnapshot) {
  return compareCveRows(a, b, true);
}

export function compareInventories(a: ScanSnapshot, b: ScanSnapshot) {
  const reason = commonReason(a, b, 'sbom');
  if (reason || !a.sbom || !b.sbom) return { reason: reason ?? 'Нет данных SBOM.' };
  return {
    delta: diff(
      a.sbom.rows,
      b.sbom.rows,
      (row) => JSON.stringify([row.ecosystem, row.name]),
      (row) => row.version,
    ),
  };
}
