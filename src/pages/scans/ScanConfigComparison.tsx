import { useId, type ReactNode } from 'react';
import type { ScanSnapshot } from './scanComparison';
import {
  compareSavedUser,
  userComparisonAnchor,
  type UserClassification,
  type UserEvidence,
} from './scanConfigComparisonPolicy';
import './scan-comparison.css';

const labels: Record<UserClassification, string> = {
  DEFAULT_ROOT: 'USER не задан или пуст: root по умолчанию',
  NUMERIC_ROOT: 'В USER указан числовой UID 0',
  NONZERO_UID: 'Проверено: в USER указан ненулевой числовой UID',
};

function evidenceLabel(evidence: UserEvidence): ReactNode {
  if ('unavailable' in evidence) return evidence.unavailable;
  return (
    <>
      {labels[evidence.classification]}
      {evidence.classification === 'NONZERO_UID' ? (
        '.'
      ) : (
        <>
          {' '}
          (<code>{evidence.classification}</code>).
        </>
      )}
    </>
  );
}

export function ScanConfigComparison({ a, b }: { a: ScanSnapshot; b: ScanSnapshot }) {
  const headingId = useId();
  const comparison = compareSavedUser(a.status, b.status);
  const { before, after } = comparison;
  if (!comparison.visible) return null;

  return (
    <section
      className="scan-compare__delta"
      id={userComparisonAnchor}
      aria-labelledby={headingId}
      tabIndex={-1}
    >
      <h2 id={headingId}>Настройки образа: USER</h2>
      <p>
        Сравниваются только метаданные USER образа. Права и пользователь запущенного контейнера не
        проверялись.
      </p>
      <dl className="scan-compare__columns">
        <div>
          <dt>
            <strong>A</strong> — исходная проверка
          </dt>
          <dd>{evidenceLabel(before)}</dd>
        </div>
        <div>
          <dt>
            <strong>B</strong> — повторная проверка
          </dt>
          <dd>{evidenceLabel(after)}</dd>
        </div>
      </dl>
      {comparison.comparable ? (
        <p>
          {comparison.before.classification === comparison.after.classification
            ? 'Классификация метаданных USER не изменилась.'
            : 'Классификация метаданных USER изменилась.'}
        </p>
      ) : (
        <p>
          <strong>Несопоставимо.</strong> {comparison.reason}
        </p>
      )}
    </section>
  );
}
