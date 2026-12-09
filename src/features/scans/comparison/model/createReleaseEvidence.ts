import { scanWorkspacePaths } from '@/features/scans/navigation';
import { isSavedScan, pinnedTarget } from '@/features/saved-report/target';
import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import { isCompareDemoId } from '@/shared/api/scans/scanComparisonFixture';
import { serializeReleaseEvidence } from './releaseEvidenceFormat';
import type { ScanSnapshot } from './scanComparison';
import type { ReleaseDecision } from './scanReleasePolicy';

// Keep in sync with the saved ID format in readCompareLocation.
const SAVED_SCAN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function matchesReportPath(path: string, scanId: string, demo: boolean): boolean {
  const validId = demo ? isCompareDemoId(scanId) : SAVED_SCAN_ID.test(scanId);
  return validId && path === `${scanWorkspacePaths(demo).list}/${scanId}`;
}

function matchesDecisionTarget(
  target: ReleaseDecision['targets']['A'] | undefined,
  status: ScanSnapshot['status'],
): boolean {
  if (!target) return false;
  return (
    target.scanId === status.scanId &&
    target.digest === status.digest &&
    target.platform === status.platform &&
    target.updatedAt === status.updatedAt
  );
}

function dbManifestDigest(snapshot: ScanSnapshot): string | null {
  // Only metadata from the loaded, validated report; status alone does not confirm the DB.
  if (snapshot.invalidReports.includes('vuln')) return null;
  return snapshot.vuln?.metadata.db?.manifestDigest ?? null;
}

export function createReleaseEvidence({
  decision,
  snapshots: [a, b],
  reports,
}: {
  decision: ReleaseDecision | null;
  snapshots: readonly [ScanSnapshot, ScanSnapshot];
  reports: Readonly<Record<'A' | 'B', string>>;
}): string | null {
  if (!decision || a.status.scanId === b.status.scanId || !isSavedScan(a.status) || !isSavedScan(b.status)) {
    return null;
  }
  if (
    !matchesDecisionTarget(decision.targets?.A, a.status) ||
    !matchesDecisionTarget(decision.targets?.B, b.status)
  ) {
    return null;
  }
  const left = pinnedTarget(a.status);
  const right = pinnedTarget(b.status);
  if (
    !left ||
    !right ||
    left.repository !== right.repository ||
    !pinnedPublicImage.safeParse(left.image).success ||
    !pinnedPublicImage.safeParse(right.image).success
  ) {
    return null;
  }

  const matchesPair = (demo: boolean) =>
    matchesReportPath(reports.A, a.status.scanId, demo) &&
    matchesReportPath(reports.B, b.status.scanId, demo);
  const demo = matchesPair(true);
  if (!demo && !matchesPair(false)) return null;

  const { cve, user, coverage } = decision;
  try {
    return serializeReleaseEvidence({
      schemaVersion: 1,
      scope: demo ? 'demo' : 'saved',
      policyVersion: decision.policyVersion,
      outcome: decision.outcome,
      snapshots: {
        A: { digest: left.digest, platform: left.platform, dbManifestDigest: dbManifestDigest(a) },
        B: { digest: right.digest, platform: right.platform, dbManifestDigest: dbManifestDigest(b) },
      },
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
    });
  } catch {
    return null;
  }
}
