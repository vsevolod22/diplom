import type { SbomRow } from '@/features/saved-report';
import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';
import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { compareInventories, compareVulnerabilities, ScanSnapshot, VulnRow } from './scanComparison';
import { compareSavedUser, type UserComparison } from './scanConfigComparisonPolicy';

type Snapshots = readonly [ScanSnapshot, ScanSnapshot];
type CveComparison = ReturnType<typeof compareVulnerabilities>;
type InventoryComparison = ReturnType<typeof compareInventories>;
export type ReleaseOutcome = 'PASS' | 'FAIL' | 'INDETERMINATE';
type RuleResult = { outcome: ReleaseOutcome; reason: string };

const isHigh = ({ severity }: VulnRow) => severity === 'HIGH' || severity === 'CRITICAL';
const canBeHigh = (row: VulnRow) => isHigh(row) || row.severity === 'UNKNOWN';

function evaluateNewCve({ delta, reason }: CveComparison): RuleResult & { example?: VulnRow } {
  if (!delta) return { outcome: 'INDETERMINATE', reason };

  const confirmed = delta.added.filter(({ row }) => isHigh(row));
  // A confirmed addition is enough to fail, even if other records cannot be classified.
  if (confirmed.length) {
    return {
      outcome: 'FAIL',
      reason: `В B появились записи HIGH/CRITICAL: ${confirmed.length}.`,
      example: confirmed[0].row,
    };
  }
  if (delta.ambiguous.some(({ after }) => after.some(canBeHigh))) {
    return {
      outcome: 'INDETERMINATE',
      reason:
        'В B есть неоднозначные записи HIGH/CRITICAL или записи с неизвестной опасностью; их нельзя считать новыми или исключить.',
    };
  }
  if (delta.added.some(({ row }) => row.severity === 'UNKNOWN')) {
    return { outcome: 'INDETERMINATE', reason: 'У новых записей в B есть неизвестный уровень опасности.' };
  }
  return { outcome: 'PASS', reason: 'Новых записей HIGH/CRITICAL нет в сопоставимых отчётах CVE.' };
}

function evaluateUser(comparison: UserComparison): RuleResult {
  if (!comparison.comparable) {
    const details = [
      'unavailable' in comparison.before ? `A: ${comparison.before.unavailable}` : null,
      'unavailable' in comparison.after ? `B: ${comparison.after.unavailable}` : null,
    ].filter(Boolean);
    return { outcome: 'INDETERMINATE', reason: details.join(' ') || comparison.reason };
  }
  const { before, after } = comparison;
  if (after.classification === 'NONZERO_UID') {
    return { outcome: 'PASS', reason: 'В B подтверждён ненулевой числовой UID.' };
  }
  if (before.classification === 'NONZERO_UID') {
    const root = after.classification === 'DEFAULT_ROOT' ? 'root по умолчанию' : 'явный UID 0';
    return { outcome: 'FAIL', reason: `В A был ненулевой UID; в B — ${root} (${after.classification}).` };
  }
  return { outcome: 'PASS', reason: 'В A и B метаданные USER соответствуют root. Это не новая регрессия.' };
}

export function evaluateReleaseDecision(snapshots: Snapshots, cve: CveComparison, reevaluating: boolean) {
  const [a, b] = snapshots;
  if (
    reevaluating ||
    a.status.scanId === b.status.scanId ||
    !isSavedScan(a.status) ||
    !isSavedScan(b.status)
  ) {
    return null;
  }
  const left = pinnedTarget(a.status);
  const right = pinnedTarget(b.status);
  if (
    !left ||
    !right ||
    left.digest === right.digest ||
    left.repository !== right.repository ||
    left.platform !== right.platform ||
    !pinnedPublicImage.safeParse(left.image).success ||
    !pinnedPublicImage.safeParse(right.image).success
  ) {
    return null;
  }

  const userComparison = compareSavedUser(a.status, b.status);
  const cveRule = evaluateNewCve(cve);
  const userRule = evaluateUser(userComparison);
  const outcomes = [cveRule.outcome, userRule.outcome];
  const outcome: ReleaseOutcome = outcomes.includes('FAIL')
    ? 'FAIL'
    : outcomes.includes('INDETERMINATE')
      ? 'INDETERMINATE'
      : 'PASS';
  return {
    outcome,
    cve: cveRule,
    user: userRule,
    userDetailsVisible: userComparison.visible,
    cveComparable: Boolean(cve.delta),
    noLongerDetected: cve.delta?.removed.length ?? 0,
  };
}

export type ReleaseDecision = NonNullable<ReturnType<typeof evaluateReleaseDecision>>;

type VersionPresence = { exact: boolean; otherVersions: boolean };

export function compareBulletinPackage([a, b]: Snapshots, inventory: InventoryComparison, query: SbomRow) {
  // The inventory delta certifies that both loaded SBOMs are complete and comparable.
  // A multi-version group prevents pairing versions, not checking exact presence by side.
  if (!inventory.delta || !a.sbom || !b.sbom) {
    return {
      kind: 'unavailable' as const,
      reason: inventory.reason ?? 'Не подтверждены полные отчёты SBOM.',
    };
  }
  const presence = (rows: readonly SbomRow[]): VersionPresence => {
    const versions = rows.filter((row) => row.ecosystem === query.ecosystem && row.name === query.name);
    return {
      exact: versions.some((row) => row.version === query.version),
      otherVersions: versions.some((row) => row.version !== query.version),
    };
  };
  return { kind: 'compared' as const, before: presence(a.sbom.rows), after: presence(b.sbom.rows) };
}
