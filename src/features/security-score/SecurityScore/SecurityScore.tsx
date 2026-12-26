import { useEffect, useId, useState, type Ref } from 'react';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { calculateSecurityScore, type VulnerabilitySeverityCounts } from '../calculateSecurityScore';
import { ScoreDetails, ScoreSummary } from '../ScoreExplanation/ScoreExplanation';
import '../security-score.css';

function ScoreRing({
  score,
  describedBy,
  partialCoverage,
}: {
  score: number | null;
  describedBy: string;
  partialCoverage: boolean;
}) {
  const valueText =
    score === null ? undefined : partialCoverage ? `${score} из 100; охват неполный` : `${score} из 100`;

  return (
    <div
      className="security-score__ring"
      role={score === null ? undefined : 'meter'}
      aria-hidden={score === null ? true : undefined}
      aria-label={score === null ? undefined : 'Индекс безопасности образа'}
      aria-describedby={score === null ? undefined : describedBy}
      aria-valuemin={score === null ? undefined : 0}
      aria-valuemax={score === null ? undefined : 100}
      aria-valuenow={score ?? undefined}
      aria-valuetext={valueText}
      data-tone={score !== null && score >= 90 ? 'accent' : undefined}
      data-partial={partialCoverage ? 'true' : undefined}
    >
      <svg viewBox="0 0 84 84" aria-hidden="true" focusable="false">
        <circle className="security-score__track" cx="42" cy="42" r="37" />
        {score !== null && score > 0 ? (
          <circle
            className="security-score__fill"
            cx="42"
            cy="42"
            r="37"
            pathLength="100"
            strokeDasharray={`${score} 100`}
            transform="rotate(-90 42 42)"
          />
        ) : null}
      </svg>
      <span className="security-score__value" aria-hidden="true">
        <strong>{score ?? '—'}</strong>
        {score !== null ? <span>/ 100</span> : null}
      </span>
    </div>
  );
}

export type SecurityScoreProps = {
  status: ScanStatus;
  counts?: VulnerabilitySeverityCounts;
  detailsRef?: Ref<HTMLDetailsElement>;
};

export function SecurityScore({ status, counts, detailsRef }: SecurityScoreProps) {
  const titleId = useId();
  const contextId = useId();
  const [asOf, setAsOf] = useState(Date.now);
  const result = calculateSecurityScore(status, { asOf, vulnerabilitySeverityCounts: counts });
  const checked = result.checks.filter(({ outcome }) => outcome === 'checked');
  const completedChecks = checked.length;
  const totalChecks = result.checks.length;
  const partialCoverage = result.score !== null && completedChecks < totalChecks;
  const completedPoints = checked.reduce((sum, check) => sum + check.points, 0);
  const completedWeight = checked.reduce((sum, check) => sum + check.weight, 0);
  const totalWeight = result.checks.reduce((sum, check) => sum + check.weight, 0);
  // Keep the capped full-scale index separate from the uncapped result for completed checks.
  const showBreakdown =
    result.score !== null && (completedWeight < totalWeight || result.score < completedPoints);

  useEffect(() => {
    function syncClock() {
      setAsOf(Date.now());
    }

    syncClock();
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', syncClock);

    return () => {
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [status]);

  useEffect(() => {
    if (result.refreshAt === null) {
      return;
    }

    const delay = Math.min(2_147_483_647, Math.max(0, result.refreshAt - Date.now()));
    const timer = window.setTimeout(() => setAsOf(Date.now()), delay);

    return () => window.clearTimeout(timer);
  }, [asOf, result.refreshAt]);

  return (
    <section className="security-score" aria-labelledby={titleId}>
      <header className="security-score__head">
        <ScoreRing score={result.score} describedBy={contextId} partialCoverage={partialCoverage} />
        <div className="security-score__body">
          <div className="security-score__title-row">
            <h3 className="security-score__title" id={titleId}>
              Индекс безопасности образа
            </h3>
            {partialCoverage ? (
              <span className="security-score__coverage-badge" data-score-coverage="partial">
                Неполный охват
              </span>
            ) : null}
          </div>
          <div className="security-score__summary" id={contextId}>
            {showBreakdown ? (
              <dl
                className="security-score__breakdown"
                aria-label="Расчёт по выполненным проверкам"
                data-score-breakdown=""
              >
                <div>
                  <dt>Проверок учтено</dt>
                  <dd>
                    {completedChecks} из {totalChecks}
                  </dd>
                </div>
                <div>
                  <dt>Баллы за выполненные проверки</dt>
                  <dd>
                    {completedPoints} из {completedWeight}
                  </dd>
                </div>
              </dl>
            ) : null}
            <ScoreSummary status={status} result={result} />
          </div>
          <span className="security-score__version">Методика v{result.version}</span>
        </div>
      </header>
      <ScoreDetails result={result} detailsRef={detailsRef} />
    </section>
  );
}
