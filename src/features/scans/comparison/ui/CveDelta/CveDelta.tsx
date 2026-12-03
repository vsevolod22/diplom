import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { compareVulnerabilities, VulnRow } from '../../analysis';
import { DeltaGroup, version } from '../DeltaGroup/DeltaGroup';

const vulnTitle = (row: VulnRow) => (
  <strong>
    <code>{row.cveId}</code>{' '}
    <span>
      {row.ecosystem} / {row.packageName}
    </span>
  </strong>
);
const vulnValue = (row: VulnRow) => `${row.installedVersion} / ${row.severity}`;

export type Reassessment = { active: boolean; toggleTo: string };

export function CveDelta({
  result,
  reassessment,
  offerReassessment,
}: {
  result: ReturnType<typeof compareVulnerabilities>;
  reassessment: Reassessment;
  offerReassessment: boolean;
}) {
  const reevaluating = reassessment.active;
  return (
    <section aria-labelledby="compare-cve" className="scan-compare__delta">
      <h2 id="compare-cve">{reevaluating ? 'Переоценка одной сборки (CVE)' : 'Уязвимости (CVE)'}</h2>
      {reevaluating ? (
        <WorkbenchLink className="scan-compare__inline-link" to={reassessment.toggleTo}>
          Обычное сравнение CVE
        </WorkbenchLink>
      ) : null}
      {result.delta ? (
        <>
          <p>
            {reevaluating
              ? 'Digest сборки один и тот же, релизы базы различаются. Ниже — различия между отчётами, а не изменения образа.'
              : 'Сравниваются записи «CVE × пакет», а не число уникальных CVE.'}
          </p>
          <div>
            <DeltaGroup
              label={reevaluating ? 'Только в B' : 'Появилось'}
              rows={result.delta.added}
              render={({ row }) => (
                <>
                  {vulnTitle(row)}
                  <p>{vulnValue(row)}</p>
                </>
              )}
            />
            <DeltaGroup
              label={reevaluating ? 'Только в A' : 'Больше не обнаружено'}
              rows={result.delta.removed}
              render={({ row }) => (
                <>
                  {vulnTitle(row)}
                  <p>{vulnValue(row)}</p>
                </>
              )}
            />
            <DeltaGroup
              label={reevaluating ? 'В обоих отчётах' : 'Сохранилось'}
              rows={[...result.delta.changed, ...result.delta.unchanged]}
              render={({ before, after }) => (
                <>
                  {vulnTitle(after)}
                  <p>
                    Версия: {version(before.installedVersion, after.installedVersion)}; опасность:{' '}
                    {version(before.severity, after.severity)}
                  </p>
                </>
              )}
            />
            {result.delta.ambiguous.length ? (
              <DeltaGroup
                label="Не сопоставлено: несколько записей"
                rows={result.delta.ambiguous}
                render={({ before, after }) => (
                  <>
                    {vulnTitle(before[0] ?? after[0])}
                    <p>
                      A: {before.map(vulnValue).join(', ') || 'нет записей'}
                      <br />
                      B: {after.map(vulnValue).join(', ') || 'нет записей'}
                    </p>
                  </>
                )}
              />
            ) : null}
          </div>
          {result.excluded.some(Boolean) ? (
            <p>
              Другие advisory ID не входят в дельту CVE: A — {result.excluded[0]}, B — {result.excluded[1]}.
            </p>
          ) : null}
          {!reevaluating ? <p>«Больше не обнаружено» не означает «исправлено».</p> : null}
        </>
      ) : (
        <p>
          <strong>Несопоставимо.</strong> {result.reason}
        </p>
      )}
      {offerReassessment ? (
        <WorkbenchLink className="scan-compare__inline-link" to={reassessment.toggleTo}>
          Посмотреть переоценку той же сборки
        </WorkbenchLink>
      ) : null}
    </section>
  );
}
