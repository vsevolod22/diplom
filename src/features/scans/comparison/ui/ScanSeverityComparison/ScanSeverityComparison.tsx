import { useId } from 'react';
import { compareSeverityEvidence, type VulnRow } from '../../analysis';

const sourceLabel = (source: string) => (source === 'unknown' ? 'неизвестный источник' : source);
const sourceObservations = {
  changed: 'Наборы источников различаются.',
  same: 'Наборы источников совпадают.',
  unknown: 'Недостаточно данных для сравнения источников.',
};

function SeveritySide({ side, row }: { side: 'A' | 'B'; row: VulnRow }) {
  const evidence = row.severityEvidence;
  const sources = evidence?.sources;

  return (
    <div>
      <dt>Отчёт {side}</dt>
      <dd>
        <p>
          Итоговая оценка: <strong>{row.severity}</strong>
        </p>
        <p>Сохранённые источники: {sources?.length ? sources.map(sourceLabel).join(', ') : 'не указаны'}</p>
        {evidence?.bySource.size ? (
          <ul className="scan-compare-severity__sources" role="list" aria-label="Оценки по источникам">
            {[...evidence.bySource].map(([source, values]) => (
              <li key={source}>
                <strong>{sourceLabel(source)}</strong>
                {values.severities.size ? `: ${[...values.severities].join(', ')}` : null}
                {[...values.cvss].map(([key, cvss]) => (
                  <p key={key}>
                    CVSS {cvss.version ?? `${cvss.family} (версия не указана)`}:{' '}
                    {cvss.reportedScore ?? 'балл недоступен'}
                    <br />
                    Вектор: {cvss.vector === null ? 'недоступен' : <code>{cvss.vector}</code>}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {evidence?.advisoryState === 'omitted'
              ? 'Оценки по источникам опущены из-за лимита отчёта.'
              : 'Нет оценок или векторов по источникам.'}
          </p>
        )}
        {evidence?.advisoryState === 'available' && evidence.limited ? (
          <p>Данные по источникам неполные.</p>
        ) : null}
      </dd>
    </div>
  );
}

export function ScanSeverityComparison({ before, after }: { before: VulnRow; after: VulnRow }) {
  const headingId = useId();
  const observation = compareSeverityEvidence(before.severityEvidence, after.severityEvidence);

  return (
    <section className="scan-compare-severity" aria-labelledby={headingId}>
      <h5 id={headingId}>Оценки по источникам: {before.cveId}</h5>
      <dl className="scan-compare-severity__sides">
        <SeveritySide side="A" row={before} />
        <SeveritySide side="B" row={after} />
      </dl>
      <p>
        {sourceObservations[observation.sources]}{' '}
        {observation.valuesDiffer
          ? 'У одного источника значения различаются.'
          : 'Различия в значениях одного источника не подтверждены.'}
      </p>
    </section>
  );
}
