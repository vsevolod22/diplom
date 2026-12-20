import { scanWorkspacePaths } from '@/features/scans/navigation';
import { isComparableDemoReport } from '@/shared/api/scans/fullReportFixture';
import { serializeReleaseEvidence } from './releaseEvidenceFormat';
import { compareInventories, compareVulnerabilities, type ScanSnapshot } from './scanComparison';
import { evaluateReleaseDecision, type ReleaseDecision } from './scanReleasePolicy';

// Keep in sync with the saved ID format in readCompareLocation.
const SAVED_SCAN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function matchesReportPath(path: string, scanId: string, demo: boolean): boolean {
  const validId = demo ? isComparableDemoReport(scanId) : SAVED_SCAN_ID.test(scanId);

  return validId && path === `${scanWorkspacePaths(demo).list}/${scanId}`;
}

function matchesDecisionTarget(
  target: ReleaseDecision['targets']['A'] | undefined,
  status: ScanSnapshot['status'],
): boolean {
  if (!target) {
    return false;
  }

  return (
    target.scanId === status.scanId &&
    target.digest === status.digest &&
    target.platform === status.platform &&
    target.updatedAt === status.updatedAt
  );
}

function dbManifestDigest(snapshot: ScanSnapshot): string | null {
  // Only metadata from the loaded, validated report; status alone does not confirm the DB.
  if (snapshot.invalidReports.includes('vuln')) {
    return null;
  }

  return snapshot.vuln?.metadata.db?.manifestDigest ?? null;
}

function projectDecision({ policyVersion, outcome, cve, user, coverage }: ReleaseDecision) {
  return {
    policyVersion,
    outcome,
    rules: {
      cve: {
        ruleId: cve.ruleId,
        outcome: cve.outcome,
        facts: cve.facts ? { addedHighCritical: cve.facts.addedHighCritical } : null,
      },
      user: {
        ruleId: user.ruleId,
        outcome: user.outcome,
        facts: user.facts ? { before: user.facts.before, after: user.facts.after } : null,
      },
      coverage: {
        ruleId: coverage.ruleId,
        outcome: coverage.outcome,
        facts: {
          cveComparable: coverage.facts.cveComparable,
          sbomComparable: coverage.facts.sbomComparable,
          userComparable: coverage.facts.userComparable,
        },
      },
    },
  };
}

export function createReleaseEvidence({
  decision,
  snapshots,
  reports,
}: {
  decision: ReleaseDecision | null;
  snapshots: readonly [ScanSnapshot, ScanSnapshot];
  reports: Readonly<Record<'A' | 'B', string>>;
}): string | null {
  const [a, b] = snapshots;

  if (
    !decision ||
    !matchesDecisionTarget(decision.targets?.A, a.status) ||
    !matchesDecisionTarget(decision.targets?.B, b.status)
  ) {
    return null;
  }

  const matchesPair = (demo: boolean) =>
    matchesReportPath(reports.A, a.status.scanId, demo) &&
    matchesReportPath(reports.B, b.status.scanId, demo);
  const demo = matchesPair(true);

  if (!demo && !matchesPair(false)) {
    return null;
  }

  try {
    // Target IDs can still match after the loaded evidence changes. Verify the decision, do not replace it.
    const current = evaluateReleaseDecision(
      snapshots,
      compareVulnerabilities(a, b),
      compareInventories(a, b),
      false,
    );

    if (!current) {
      return null;
    }

    const { A, B } = current.targets;
    const envelope = {
      schemaVersion: 1,
      scope: demo ? 'demo' : 'saved',
      snapshots: {
        A: { digest: A.digest, platform: A.platform, dbManifestDigest: dbManifestDigest(a) },
        B: { digest: B.digest, platform: B.platform, dbManifestDigest: dbManifestDigest(b) },
      },
    };
    const bytes = serializeReleaseEvidence({ ...envelope, ...projectDecision(decision) });

    return bytes === serializeReleaseEvidence({ ...envelope, ...projectDecision(current) }) ? bytes : null;
  } catch {
    return null;
  }
}
