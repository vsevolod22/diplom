import type { SbomRow } from '@/features/saved-report';
import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';
import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import {
  comparisonReportGap,
  type compareInventories,
  type compareVulnerabilities,
  type ScanSnapshot,
  type VulnRow,
} from './scanComparison';
import { compareSavedUser, type UserClassification, type UserComparison } from './scanConfigComparisonPolicy';

type Snapshots = readonly [ScanSnapshot, ScanSnapshot];
type CveComparison = ReturnType<typeof compareVulnerabilities>;
type InventoryComparison = ReturnType<typeof compareInventories>;
export type ReleaseOutcome = 'PASS' | 'FAIL' | 'INDETERMINATE';
type RuleResult<Id extends string> = { ruleId: Id; outcome: ReleaseOutcome; reason: string };
type CveRule = RuleResult<'new-high-critical'> & {
  example?: VulnRow;
  facts?: { addedHighCritical: number };
};
type UserRule = RuleResult<'user-root-regression'> & {
  facts?: { before: UserClassification; after: UserClassification };
};
type CoverageFacts = { cveComparable: boolean; sbomComparable: boolean; userComparable: boolean };
type CoverageRule = RuleResult<'required-coverage'> & { facts: CoverageFacts };
type ReleaseTarget = { scanId: string; digest: string; platform: string; updatedAt?: string };

export type ReleaseDecision = {
  policyVersion: 'oci-release-v1';
  // In-memory binding for consumers; this is not part of the public evidence file.
  targets: Readonly<Record<'A' | 'B', ReleaseTarget>>;
  outcome: ReleaseOutcome;
  cve: CveRule;
  user: UserRule;
  coverage: CoverageRule;
  userDetailsVisible: boolean;
  cveComparable: boolean;
  noLongerDetected: number;
};

const isHigh = ({ severity }: VulnRow) => severity === 'HIGH' || severity === 'CRITICAL';
const canBeHigh = (row: VulnRow) => isHigh(row) || row.severity === 'UNKNOWN';

function evaluateNewCve({ delta, reason }: CveComparison): CveRule {
  const ruleId = 'new-high-critical';
  if (!delta) return { ruleId, outcome: 'INDETERMINATE', reason };

  // Repeated rows need no pairing when the key is absent in A. Keep regular additions first for the example.
  const added = [
    ...delta.added.map(({ row }) => row),
    ...delta.ambiguous.flatMap(({ before, after }) => (before.length === 0 ? after : [])),
  ];
  const confirmed = added.filter(isHigh);
  const facts = { addedHighCritical: confirmed.length };
  // A confirmed addition is enough to fail, even if other records cannot be classified.
  if (confirmed.length) {
    return {
      ruleId,
      facts,
      outcome: 'FAIL',
      reason: `В B появились записи HIGH/CRITICAL: ${confirmed.length}.`,
      example: confirmed[0],
    };
  }
  if (delta.ambiguous.some(({ before, after }) => before.length > 0 && after.some(canBeHigh))) {
    return {
      ruleId,
      facts,
      outcome: 'INDETERMINATE',
      reason:
        'В B есть неоднозначные записи HIGH/CRITICAL или записи с неизвестной опасностью; их нельзя считать новыми или исключить.',
    };
  }
  if (added.some(({ severity }) => severity === 'UNKNOWN')) {
    return {
      ruleId,
      facts,
      outcome: 'INDETERMINATE',
      reason: 'У новых записей в B есть неизвестный уровень опасности.',
    };
  }
  return {
    ruleId,
    facts,
    outcome: 'PASS',
    reason: 'Новых записей HIGH/CRITICAL нет в сопоставимых отчётах CVE.',
  };
}

function evaluateUser(comparison: UserComparison): UserRule {
  const ruleId = 'user-root-regression';
  if (!comparison.comparable) {
    const details = [
      'unavailable' in comparison.before ? `A: ${comparison.before.unavailable}` : null,
      'unavailable' in comparison.after ? `B: ${comparison.after.unavailable}` : null,
    ].filter(Boolean);
    return { ruleId, outcome: 'INDETERMINATE', reason: details.join(' ') || comparison.reason };
  }
  const { before, after } = comparison;
  const facts = { before: before.classification, after: after.classification };
  if (after.classification === 'NONZERO_UID') {
    return { ruleId, facts, outcome: 'PASS', reason: 'В B подтверждён ненулевой числовой UID.' };
  }
  if (before.classification === 'NONZERO_UID') {
    const root = after.classification === 'DEFAULT_ROOT' ? 'root по умолчанию' : 'явный UID 0';
    return {
      ruleId,
      facts,
      outcome: 'FAIL',
      reason: `В A был ненулевой UID; в B — ${root} (${after.classification}).`,
    };
  }
  return {
    ruleId,
    facts,
    outcome: 'PASS',
    reason: 'В A и B метаданные USER соответствуют root. Это не новая регрессия.',
  };
}

function evaluateCoverage(facts: CoverageFacts): CoverageRule {
  const missing = [];
  if (!facts.cveComparable) missing.push('CVE');
  if (!facts.sbomComparable) missing.push('SBOM');
  if (!facts.userComparable) missing.push('USER');

  return {
    ruleId: 'required-coverage',
    facts,
    outcome: missing.length ? 'INDETERMINATE' : 'PASS',
    reason: missing.length
      ? `Не подтверждены обязательные данные для сравнения: ${missing.join(', ')}.`
      : 'Подтверждены полные сопоставимые отчёты CVE и SBOM и сопоставимая проверка USER.',
  };
}

export function evaluateReleaseDecision(
  snapshots: Snapshots,
  cve: CveComparison,
  inventory: InventoryComparison,
  reevaluating: boolean,
): ReleaseDecision | null {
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

  // If a caller supplies a cached delta, do not use it after its report becomes incomplete.
  const cveGap = cve.delta ? comparisonReportGap(a, b, 'vuln') : null;
  const sbomGap = inventory.delta ? comparisonReportGap(a, b, 'sbom') : null;
  const userComparison = compareSavedUser(a.status, b.status);
  const cveRule = evaluateNewCve(cveGap ? { reason: cveGap } : cve);
  const userRule = evaluateUser(userComparison);
  const coverage = evaluateCoverage({
    cveComparable: Boolean(cve.delta) && !cveGap,
    sbomComparable: Boolean(inventory.delta) && !sbomGap,
    userComparable: userComparison.comparable,
  });
  const outcomes = [cveRule.outcome, userRule.outcome, coverage.outcome];
  const outcome: ReleaseOutcome = outcomes.includes('FAIL')
    ? 'FAIL'
    : outcomes.includes('INDETERMINATE')
      ? 'INDETERMINATE'
      : 'PASS';
  return {
    policyVersion: 'oci-release-v1',
    targets: {
      A: {
        scanId: a.status.scanId,
        digest: left.digest,
        platform: left.platform,
        updatedAt: a.status.updatedAt,
      },
      B: {
        scanId: b.status.scanId,
        digest: right.digest,
        platform: right.platform,
        updatedAt: b.status.updatedAt,
      },
    },
    outcome,
    cve: cveRule,
    user: userRule,
    coverage,
    userDetailsVisible: userComparison.visible,
    cveComparable: coverage.facts.cveComparable,
    noLongerDetected: cveGap ? 0 : (cve.delta?.removed.length ?? 0),
  };
}

type VersionPresence = { exact: boolean; otherVersions: boolean };

export function compareBulletinPackage([a, b]: Snapshots, inventory: InventoryComparison, query: SbomRow) {
  const gap = inventory.delta ? comparisonReportGap(a, b, 'sbom') : null;
  if (gap || !inventory.delta || !a.sbom || !b.sbom) {
    return {
      kind: 'unavailable' as const,
      reason: gap ?? inventory.reason ?? 'Не подтверждены полные отчёты SBOM.',
    };
  }
  // A multi-version group prevents pairing versions, not checking exact presence by side.
  const presence = (rows: readonly SbomRow[]): VersionPresence => {
    const versions = rows.filter((row) => row.ecosystem === query.ecosystem && row.name === query.name);
    return {
      exact: versions.some((row) => row.version === query.version),
      otherVersions: versions.some((row) => row.version !== query.version),
    };
  };
  return { kind: 'compared' as const, before: presence(a.sbom.rows), after: presence(b.sbom.rows) };
}
