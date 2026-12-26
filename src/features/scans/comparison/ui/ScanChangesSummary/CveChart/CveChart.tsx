import type { CveSummary } from '../changeSummary';

const CHART_SIDES = ['A', 'B'] as const;

export function CveChart({ counts }: Pick<CveSummary, 'counts'>) {
  let max = 1;
  let totalA = 0;
  let totalB = 0;
  for (const { A, B } of counts) {
    max = Math.max(max, A, B);
    totalA += A;
    totalB += B;
  }

  return (
    <figure className="scan-changes__chart">
      <figcaption className="scan-changes__chart-caption">
        <h3>Записи CVE по опасности</h3>
        <p>
          Всего: A — {totalA}, B — {totalB}
        </p>
      </figcaption>
      <table>
        <thead>
          <tr>
            <th scope="col">Уровень</th>
            <th scope="col" data-side="A">
              A · до
            </th>
            <th scope="col" data-side="B">
              B · после
            </th>
          </tr>
        </thead>
        <tbody>
          {counts.map((level) => (
            <tr key={level.severity}>
              <th scope="row">{level.severity}</th>
              {CHART_SIDES.map((side) => (
                <td key={side} data-side={side}>
                  <span>{level[side]}</span>
                  <span className="scan-changes__bar" aria-hidden="true">
                    <span style={{ width: `${(level[side] / max) * 100}%` }} />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
