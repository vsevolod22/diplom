import { useId, type ReactNode } from 'react';
import {
  compareSavedUser,
  userComparisonAnchor,
  type ScanSnapshot,
  type UserClassification,
  type UserEvidence,
} from '../../analysis';
import '../../styles/scan-comparison.css';

const labels: Record<UserClassification, string> = {
  DEFAULT_ROOT: 'USER не задан или пуст: root по умолчанию',
  NUMERIC_ROOT: 'Числовой UID 0',
  NONZERO_UID: 'Ненулевой числовой UID',
};

function evidenceLabel(evidence: UserEvidence): ReactNode {
  if ('unavailable' in evidence) {
    return evidence.unavailable;
  }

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

  if (!comparison.visible) {
    return null;
  }

  return (
    <section
      className="scan-compare__delta"
      id={userComparisonAnchor}
      aria-labelledby={headingId}
      tabIndex={-1}
    >
      <h2 id={headingId}>Настройки образа: USER</h2>
      <dl className="scan-compare__columns">
        <div>
          <dt>A</dt>
          <dd>{evidenceLabel(before)}</dd>
        </div>
        <div>
          <dt>B</dt>
          <dd>{evidenceLabel(after)}</dd>
        </div>
      </dl>
      {comparison.comparable ? (
        <p>
          {comparison.before.classification === comparison.after.classification
            ? 'Классификация USER совпадает.'
            : 'Классификация USER различается.'}
        </p>
      ) : (
        <p>
          <strong>Несопоставимо.</strong> {comparison.reason}
        </p>
      )}
      <details className="scan-compare__group">
        <summary>Что проверялось</summary>
        <p>Метаданные образа. Права и пользователь запущенного контейнера не проверялись.</p>
      </details>
    </section>
  );
}
