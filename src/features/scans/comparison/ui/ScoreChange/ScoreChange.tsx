import { useState } from 'react';
import {
  calculateSecurityScore,
  SECURITY_SCORE_VERSION,
} from '@/features/security-score/calculateSecurityScore';
import { severityCounts } from '@/features/security-score/scoreEvidence';
import type { ScanSnapshot } from '../../analysis';

export function ScoreChange({ a, b }: { a: ScanSnapshot; b: ScanSnapshot }) {
  const [asOf] = useState(Date.now);
  const secretA = a.status.perCheck?.secret;
  const secretB = b.status.perCheck?.secret;

  if (secretA || secretB) {
    if (
      secretA?.outcome !== 'checked' ||
      secretB?.outcome !== 'checked' ||
      !secretA.scannerVersion ||
      secretA.scannerVersion !== secretB.scannerVersion ||
      secretA.checksVersion !== secretB.checksVersion
    ) {
      return null;
    }
  }

  const [before, after] = [a, b].map(({ status, vuln }) =>
    calculateSecurityScore(status, { asOf, vulnerabilitySeverityCounts: severityCounts(vuln?.rows ?? []) }),
  );

  if (
    before.score === null ||
    after.score === null ||
    before.checks.some(
      (check, index) =>
        check.outcome !== after.checks[index].outcome ||
        !['checked', 'not-requested'].includes(check.outcome),
    )
  ) {
    return null;
  }

  const change = after.score - before.score;
  const limited = before.limits.length || after.limits.length;

  return (
    <div className="scan-changes__card">
      <h3>
        Индекс безопасности · A {before.score} → B {after.score} из 100
      </h3>
      <p>
        {change ? `Изменение: ${change > 0 ? '+' : '−'}${Math.abs(change)}.` : 'Балл не изменился.'}
        {` Методика v${SECURITY_SCORE_VERSION} на момент загрузки сравнения.`}
        {!secretA ? ' Поиск секретов не входил в обе проверки.' : ''}
        {limited ? ' Ограничения оценки указаны в отчётах.' : ''}
      </p>
    </div>
  );
}
