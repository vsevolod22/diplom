import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { ScanBulletinChecklist, type useBulletinWorkspace } from '@/features/scan-bulletin-checklist';
import { ScanPackageImpact } from '@/features/scan-package-impact';
import { ScanReleaseVerification } from '@/features/release-verification';
import { ScanFailureSummary } from '../ScanFailureSummary/ScanFailureSummary';
import { ScanSbomWatchPanel } from '@/features/scan-sbom-watch';

const demoPackageScans = compareDemoScans().flatMap((scan) =>
  scan.imageReference ? [{ ...scan, targetLabel: scan.imageReference }] : [],
);

type ToolsProps = {
  demo: boolean;
  owner: string;
  scope: readonly unknown[];
  transport: ScanTransport;
  scans: ScanSummary[] | undefined;
  historyComplete: boolean;
  showImageTools: boolean;
  showWatchPanel: boolean;
  showFailures: boolean;
  bulletin: ReturnType<typeof useBulletinWorkspace>;
};

export function ScanListTools({
  demo,
  owner,
  scope,
  transport,
  scans,
  historyComplete,
  showImageTools,
  showWatchPanel,
  showFailures,
  bulletin,
}: ToolsProps) {
  if (!showWatchPanel && !scans) {
    return null;
  }

  const packageScans = owner && scans ? (demo ? demoPackageScans : scans) : undefined;

  return (
    <div className="scan-list__tools">
      {showWatchPanel ? (
        <ScanSbomWatchPanel owner={owner} scope={scope} transport={transport} scans={scans} />
      ) : null}
      {scans && showFailures ? <ScanFailureSummary scans={scans} transport={transport} demo={demo} /> : null}
      {scans && !demo && showImageTools ? (
        <ScanReleaseVerification
          scans={scans}
          complete={historyComplete}
          transport={transport}
          scope={scope}
        />
      ) : null}
      {packageScans ? (
        <>
          {showImageTools ? (
            <ScanPackageImpact
              scans={packageScans}
              complete={historyComplete}
              transport={transport}
              scope={scope}
              demo={demo}
              onSaveBulletin={bulletin.offer}
            />
          ) : null}
          <ScanBulletinChecklist
            owner={owner}
            demo={demo}
            scans={packageScans}
            transport={transport}
            scope={scope}
            {...bulletin.editor}
          />
          {bulletin.confirmation}
        </>
      ) : null}
    </div>
  );
}
