import { useMemo, type ReactNode } from 'react';
import { useComparisonState } from '../../model/useComparisonState';
import {
  canReassessCve,
  compareCveReassessment,
  compareInventories,
  compareSavedUser,
  compareVulnerabilities,
  type ScanSnapshot,
  evaluateReleaseDecision,
  userComparisonAnchor,
} from '../../analysis';
import { pinnedTarget } from '@/features/saved-report/target';
import { useHashTargetFocus } from '../../model/useHashTargetFocus';
import { ScoreChange } from '../ScoreChange/ScoreChange';
import { CveDelta, type Reassessment } from '../CveDelta/CveDelta';
import { SbomDelta } from '../SbomDelta/SbomDelta';
import { ScanChangesSummary } from '../ScanChangesSummary/ScanChangesSummary';
import { ScanPackageComparison } from '../ScanPackageComparison/ScanPackageComparison';
import { ScanPassport } from '../ScanPassport/ScanPassport';
import { ScanReleaseSummary } from '../ScanReleaseSummary/ScanReleaseSummary';

export function ScanComparisonResults({
  snapshots: [a, b],
  listPath,
  selectors,
  actions,
  reassessment,
  followup,
  supplement,
  canCopyReleaseSummary,
  onRetryInventory,
}: {
  snapshots: readonly [ScanSnapshot, ScanSnapshot];
  listPath: string;
  selectors: readonly [string | undefined, string | undefined];
  actions: ReactNode;
  reassessment: Reassessment;
  followup?: ReactNode;
  supplement?: ReactNode;
  canCopyReleaseSummary?: () => boolean;
  onRetryInventory?: () => void;
}) {
  const [mode, setMode] = useComparisonState<'categories' | 'packages'>('mode', 'categories');
  const outputId = 'compare-details';
  const reevaluating = reassessment.active;
  const targetA = pinnedTarget(a.status);
  const targetB = pinnedTarget(b.status);
  const canSwitchMode = !reevaluating && targetA && targetB && targetA.digest !== targetB.digest;
  useHashTargetFocus(canSwitchMode ? outputId : null);
  useHashTargetFocus(supplement ? userComparisonAnchor : null, supplement);
  const canRenderSecurityScore =
    canSwitchMode &&
    a.status.scanId !== b.status.scanId &&
    targetA.repository === targetB.repository &&
    targetA.platform === targetB.platform &&
    [a.status, b.status].every(({ state }) => state === 'completed' || state === 'partial') &&
    a.status.profile !== undefined &&
    a.status.profile === b.status.profile;
  const cve = useMemo(
    () => (reevaluating ? compareCveReassessment(a, b) : compareVulnerabilities(a, b)),
    [a, b, reevaluating],
  );
  const inventory = useMemo(() => compareInventories(a, b), [a, b]);
  const user = compareSavedUser(a.status, b.status);
  const releaseDecision = useMemo(
    () => evaluateReleaseDecision([a, b], cve, inventory, reevaluating),
    [a, b, cve, inventory, reevaluating],
  );
  const reports = {
    A: `${listPath}/${encodeURIComponent(a.status.scanId)}`,
    B: `${listPath}/${encodeURIComponent(b.status.scanId)}`,
  };
  const offerReassessment = !reevaluating && !cve.delta && canReassessCve(a, b);
  const categories = (
    <div className="scan-compare__columns">
      <CveDelta result={cve} reassessment={reassessment} offerReassessment={offerReassessment} />
      <SbomDelta result={inventory} onRetry={onRetryInventory} />
    </div>
  );

  return (
    <>
      {releaseDecision ? (
        <ScanReleaseSummary
          decision={releaseDecision}
          snapshots={[a, b]}
          inventory={inventory}
          reports={reports}
          canCopy={canCopyReleaseSummary}
        />
      ) : null}
      {canSwitchMode ? (
        <ScanChangesSummary
          cve={cve}
          inventory={inventory}
          user={user}
          reports={reports}
          detailsId={outputId}
          securityScore={
            canRenderSecurityScore && cve.delta && inventory.delta && user.comparable ? (
              <ScoreChange a={a} b={b} />
            ) : null
          }
        />
      ) : null}
      <section className="scan-compare__builds" aria-labelledby="compare-builds">
        <header className="scan-compare__builds-heading">
          <h2 id="compare-builds">Сборки A → B</h2>
          {actions}
        </header>
        {a.status.scanId === b.status.scanId ? (
          <p role="status">Для A и B выбран один отчёт. Для повторной проверки выберите другой отчёт B.</p>
        ) : null}
        <div className="scan-compare__columns">
          <ScanPassport side="A" snapshot={a} listPath={listPath} selector={selectors[0]} />
          <ScanPassport side="B" snapshot={b} listPath={listPath} selector={selectors[1]} />
        </div>
      </section>
      {followup}
      {canSwitchMode ? (
        <div className="scan-compare-mode">
          <div className="scan-compare-mode__controls" role="group" aria-label="Режим сравнения">
            <button
              type="button"
              aria-controls={outputId}
              aria-pressed={mode === 'categories'}
              onClick={() => setMode('categories')}
            >
              По категориям
            </button>
            <button
              type="button"
              aria-controls={outputId}
              aria-pressed={mode === 'packages'}
              onClick={() => setMode('packages')}
            >
              По пакетам
            </button>
          </div>
          <div id={outputId} tabIndex={-1}>
            {mode === 'packages' ? (
              <ScanPackageComparison cve={cve} inventory={inventory} reports={reports} />
            ) : (
              categories
            )}
          </div>
        </div>
      ) : (
        categories
      )}
      {supplement}
    </>
  );
}
