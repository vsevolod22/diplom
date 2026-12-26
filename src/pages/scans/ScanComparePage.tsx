import { ScanShell } from '@/widgets/scan-shell';
import { isSavedScan } from '@/features/saved-report/target';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { scanSession } from '@/shared/api/auth/scanSession';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { fullReportFixture } from '@/shared/api/scans/fullReportFixture';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';

// Load the shared workbench and status styles before the controls and result panels.
import './scan-workbench-v2.css';
import { useComparisonSelection } from './compare/session/useComparisonSelection';
import { useCompareReports } from './compare/useCompareReports';
import { useComparisonFeedback } from './compare/session/useComparisonFeedback';
import { ComparisonView } from './compare/session/ComparisonView/ComparisonView';
import { ComparisonOutput } from './compare/session/ComparisonOutput/ComparisonOutput';
import { ScanPairNote } from '@/features/scans/comparison/presentation';
import '@/features/scans/comparison/styles/scan-comparison.css';

const demoScope = ['scans', 'comparison-fixture'] as const;
function comparableExamples() {
  return [...compareDemoScans(), { ...fullReportFixture().status, targetLabel: 'Полный учебный отчёт' }];
}

const demoTransport: ScanTransport = {
  ...fixtureScanTransport,
  async list() {
    return comparableExamples();
  },
  async listPage() {
    return { scans: comparableExamples(), nextCursor: null };
  },
};

export function ScanComparePage({ demo = false, embedded = false }: { demo?: boolean; embedded?: boolean }) {
  const live = useLiveScanSession();
  const scope = demo ? demoScope : (live?.scope ?? ['live-scans', 'unavailable']);
  const transport = demo ? demoTransport : (live?.transport ?? unavailableScanTransport);

  return (
    <CompareSession
      key={JSON.stringify(scope)}
      scope={scope}
      transport={transport}
      demo={demo}
      owner={demo ? 'demo' : (live?.scope[2] ?? '')}
      embedded={embedded}
    />
  );
}

function CompareSession({
  scope,
  transport,
  demo,
  owner,
  embedded,
}: {
  scope: readonly unknown[];
  transport: ScanTransport;
  demo: boolean;
  owner: string;
  embedded: boolean;
}) {
  const paths = scanWorkspacePaths(demo);
  const { applied, history, form } = useComparisonSelection(transport, scope, demo);
  const { committed, valid, followupId } = applied;
  const reports = useCompareReports({ scope, transport, committed, valid, denied: history.denied });
  const feedback = useComparisonFeedback(reports, {
    denied: history.denied,
    sameSelection: form.sameSelection,
    followupId,
  });
  const showNote = reports.noteSnapshots?.every((item) => isSavedScan(item.status));

  function canCopyReleaseSummary() {
    if (!reports.isSnapshotCurrent()) {
      return false;
    }

    if (demo) {
      return true;
    }

    const { subject, generation } = scanSession();

    return !!subject && generation === scope[1] && subject === scope[2];
  }

  return (
    <ScanShell demo={demo} compact embedded={embedded}>
      <ComparisonView
        demo={demo}
        embedded={embedded}
        paths={paths}
        history={history}
        form={form}
        committed={committed}
        pending={reports.pending}
        feedback={feedback}
        note={
          showNote ? (
            <ScanPairNote
              owner={owner}
              aId={committed.a}
              bId={committed.b}
              demo={demo}
              sessionScope={scope}
            />
          ) : null
        }
      >
        {reports.snapshots ? (
          <ComparisonOutput
            applied={applied}
            snapshots={reports.snapshots}
            scans={history.scans}
            listPath={paths.list}
            onRetryInventory={feedback.retry}
            canCopyReleaseSummary={reports.copyReady ? canCopyReleaseSummary : undefined}
          />
        ) : null}
      </ComparisonView>
    </ScanShell>
  );
}
