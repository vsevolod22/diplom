import { pinnedTarget } from '@/features/saved-report/target';
import { scanCheckLabels, type scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanCoverage, ScanResults, ScanStatus } from '@/shared/api/scans/scanTransport';

export function reportCoverage({
  demo,
  active,
  snapshot,
  checkSnapshot,
  reportData,
}: {
  demo: boolean;
  active: boolean;
  snapshot: ScanStatus | undefined;
  checkSnapshot: ReturnType<typeof scanCheckSnapshot> | undefined;
  reportData: ScanResults | undefined;
}) {
  const pendingChecks = demo
    ? []
    : (checkSnapshot?.entries.filter((item) => item.outcome === null).map((item) => item.check) ?? []);
  const statusCoverage: Array<ScanCoverage & { pendingPublication?: boolean }> | undefined =
    checkSnapshot?.entries.flatMap(({ check, outcome, result }) =>
      outcome === null
        ? []
        : [
            {
              check: scanCheckLabels[check],
              status: outcome,
              reason: result?.reason ?? result?.errorCode ?? undefined,
              failureDetail: result?.failureDetail,
              scannerVersion: result?.scannerVersion ?? undefined,
              checksVersion: result?.checksVersion,
              resourcePolicyVersion: result?.resourcePolicyVersion,
              pendingPublication: active && !!snapshot?.progress && !result,
            },
          ],
    );
  // Pinned comparison demos store coverage on the status; legacy demo fixtures use the results page.
  const useStatusCoverage = !demo || (snapshot && pinnedTarget(snapshot) !== null);
  const coverage = (useStatusCoverage ? statusCoverage : reportData?.coverage) ?? [];

  return { pendingChecks, coverage };
}
