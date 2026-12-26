import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { GitHubCompareSelection } from './github-compare/GitHubCompareSelection/GitHubCompareSelection';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ScanShell } from '@/widgets/scan-shell';
import { ComparisonHistoryControls } from './github-compare/ComparisonHistoryControls/ComparisonHistoryControls';
import { useComparisonHistory } from './github-compare/useComparisonHistory';
import { useComparisonVisit } from './github-compare/useComparisonVisit';
import './scan-workbench-v2.css';
import './github-scans.css';
import './github-compare.css';

export function GitHubComparePage({ embedded = false }: { embedded?: boolean }) {
  const live = useLiveScanSession();
  const identity = useScanSession();

  if (!live || live.scope[1] !== identity.generation || live.scope[2] !== identity.subject) {
    return null;
  }

  return <GitHubCompareSession key={JSON.stringify(live.scope)} scope={live.scope} embedded={embedded} />;
}

function GitHubCompareSession({ scope, embedded }: { scope: LiveContext['scope']; embedded: boolean }) {
  const visit = useComparisonVisit(scope);
  const { controls, selection, message, denied, unavailable } = useComparisonHistory(scope, visit);
  const historyControls = <ComparisonHistoryControls {...controls} />;
  const Heading = embedded ? 'h2' : 'h1';

  return (
    <ScanShell demo={false} compact embedded={embedded}>
      <div className="workbench-v2 github-scans github-compare">
        <header className="workbench-v2__heading">
          <Heading>Сравнение коммитов GitHub</Heading>
        </header>
        <WorkbenchLink to="/scans/github">К проверкам GitHub</WorkbenchLink>
        {!selection ? (
          <section className="github-scans__panel" aria-labelledby="github-compare-selection">
            <h2 id="github-compare-selection" tabIndex={-1}>
              Сохранённые отчёты
            </h2>
            {historyControls}
            {message ? <p role="status">{message}</p> : null}
            {!denied ? (
              <WorkbenchLink key={unavailable ? 'unavailable' : 'waiting'} to="/scans/github#github-history">
                Перейти к статусам проверок
              </WorkbenchLink>
            ) : null}
          </section>
        ) : (
          <GitHubCompareSelection key={visit.entryKey} visit={visit} {...selection}>
            {historyControls}
          </GitHubCompareSelection>
        )}
      </div>
    </ScanShell>
  );
}
