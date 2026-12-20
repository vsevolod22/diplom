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
type ReleaseTargets = Readonly<Record<'A' | 'B', ReleaseTarget>>;

export type ReleaseDecision = {
  policyVersion: 'oci-release-v1';
  // In-memory binding for consumers; this is not part of the public evidence file.
  targets: ReleaseTargets;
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

  if (!delta) {
    return { ruleId, outcome: 'INDETERMINATE', reason };
  }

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

  const ambiguousRisk = delta.ambiguous.some(
    ({ before, after }) => before.length > 0 && after.some(canBeHigh),
  );

  if (ambiguousRisk) {
    return {
      ruleId,
      facts,
      outcome: 'INDETERMINATE',
      reason:
        'В B есть неоднозначные записи HIGH/CRITICAL или записи с неизвестной опасностью; их нельзя считать новыми или исключить.',
    };
  }

  const unknownSeverity = added.some(({ severity }) => severity === 'UNKNOWN');

  if (unknownSeverity) {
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

  if (!facts.cveComparable) {
    missing.push('CVE');
  }

  if (!facts.sbomComparable) {
    missing.push('SBOM');
  }

  if (!facts.userComparable) {
    missing.push('USER');
  }

  return {
    ruleId: 'required-coverage',
    facts,
    outcome: missing.length ? 'INDETERMINATE' : 'PASS',
    reason: missing.length
      ? `Не подтверждены обязательные данные для сравнения: ${missing.join(', ')}.`
      : 'Подтверждены полные сопоставимые отчёты CVE и SBOM и сопоставимая проверка USER.',
  };
}

function releaseCandidate({ status }: ScanSnapshot) {
  if (!isSavedScan(status)) {
    return null;
  }

  const pinned = pinnedTarget(status);

  if (!pinned || !pinnedPublicImage.safeParse(pinned.image).success) {
    return null;
  }

  const { scanId, updatedAt } = status;
  const { repository, digest, platform } = pinned;

  return { repository, target: { scanId, digest, platform, updatedAt } };
}

function releaseTargets([a, b]: Snapshots): ReleaseTargets | null {
  if (a.status.scanId === b.status.scanId) {
    return null;
  }

  const left = releaseCandidate(a);
  const right = releaseCandidate(b);

  if (!left || !right) {
    return null;
  }

  const differentBuilds = left.target.digest !== right.target.digest;
  const sameRepository = left.repository === right.repository;
  const samePlatform = left.target.platform === right.target.platform;

  const comparable = differentBuilds && sameRepository && samePlatform;

  if (!comparable) {
    return null;
  }

  return { A: left.target, B: right.target };
}

function releaseOutcome(cve: CveRule, user: UserRule, coverage: CoverageRule): ReleaseOutcome {
  const outcomes = [cve.outcome, user.outcome, coverage.outcome];

  // Missing coverage cannot cancel a confirmed regression.
  if (outcomes.includes('FAIL')) {
    return 'FAIL';
  }

  if (outcomes.includes('INDETERMINATE')) {
    return 'INDETERMINATE';
  }

  return 'PASS';
}

// A cached delta can outlive its source report.
function inventoryGap([a, b]: Snapshots, inventory: InventoryComparison) {
  if (!inventory.delta) {
    return inventory.reason ?? 'Не подтверждены полные отчёты SBOM.';
  }

  return comparisonReportGap(a, b, 'sbom');
}

export function evaluateReleaseDecision(
  snapshots: Snapshots,
  cve: CveComparison,
  inventory: InventoryComparison,
  reevaluating: boolean,
): ReleaseDecision | null {
  if (reevaluating) {
    return null;
  }

  const targets = releaseTargets(snapshots);

  if (!targets) {
    return null;
  }

  const [a, b] = snapshots;
  const gap = cve.delta ? comparisonReportGap(a, b, 'vuln') : null;
  const verifiedCve = gap ? { reason: gap } : cve;
  const userComparison = compareSavedUser(a.status, b.status);

  const cveRule = evaluateNewCve(verifiedCve);
  const userRule = evaluateUser(userComparison);
  const coverage = evaluateCoverage({
    cveComparable: Boolean(verifiedCve.delta),
    sbomComparable: inventoryGap(snapshots, inventory) === null,
    userComparable: userComparison.comparable,
  });

  return {
    policyVersion: 'oci-release-v1',
    targets,
    outcome: releaseOutcome(cveRule, userRule, coverage),
    cve: cveRule,
    user: userRule,
    coverage,
    userDetailsVisible: userComparison.visible,
    cveComparable: coverage.facts.cveComparable,
    noLongerDetected: verifiedCve.delta?.removed.length ?? 0,
  };
}

type VersionPresence = { exact: boolean; otherVersions: boolean };

// A multi-version group prevents pairing versions, not checking exact presence by side.
function packagePresence(rows: readonly SbomRow[], query: SbomRow): VersionPresence {
  const versions = rows.filter((row) => row.ecosystem === query.ecosystem && row.name === query.name);

  return {
    exact: versions.some((row) => row.version === query.version),
    otherVersions: versions.some((row) => row.version !== query.version),
  };
}

export function compareBulletinPackage(snapshots: Snapshots, inventory: InventoryComparison, query: SbomRow) {
  const [a, b] = snapshots;
  const gap = inventoryGap(snapshots, inventory);

  if (gap !== null) {
    return { kind: 'unavailable' as const, reason: gap };
  }

  if (!a.sbom || !b.sbom) {
    return {
      kind: 'unavailable' as const,
      reason: 'Не подтверждены полные отчёты SBOM.',
    };
  }

  return {
    kind: 'compared' as const,
    before: packagePresence(a.sbom.rows, query),
    after: packagePresence(b.sbom.rows, query),
  };
}
