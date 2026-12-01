import { useId } from 'react';
import type { VulnRow } from './scanComparison';
import { compareSeverityEvidence } from './scanSeverityEvidence';

const sourceLabel = (source: string) => (source === 'unknown' ? 'неизвестный источник' : source);
const sourceObservations = {
  changed: 'Сохранённые наборы источников различаются.',
  same: 'Сохранённый набор источников совпадает.',
  unknown: 'Нет подтверждённых данных для сравнения наборов источников.',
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
              ? 'Оценки по источникам не включены из-за ограничения объёма отчёта.'
              : 'Нет доступных оценок или векторов по источникам.'}
          </p>
        )}
        {evidence?.advisoryState === 'available' && evidence.limited ? (
          <p>Отчёт отмечает ограничения данных по источникам.</p>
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
      <h5 id={headingId}>Что изменилось в оценке: {before.cveId}</h5>
      <dl className="scan-compare-severity__sides">
        <SeveritySide side="A" row={before} />
        <SeveritySide side="B" row={after} />
      </dl>
      <p>
        {sourceObservations[observation.sources]}{' '}
        {observation.valuesDiffer
          ? 'Есть различия в сохранённых значениях по одному и тому же источнику.'
          : 'Изменение значений по одному и тому же источнику не подтверждено.'}
      </p>
      <p>По сохранённым данным нельзя установить, почему сканер выбрал итоговую оценку.</p>
    </section>
  );
}
