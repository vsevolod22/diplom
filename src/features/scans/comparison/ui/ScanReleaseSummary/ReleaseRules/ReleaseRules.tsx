import type { ReactNode } from 'react';
import type { ReleaseOutcome } from '../../../analysis';
import { releaseReviewRuleTitles } from '../../../model/formatReleaseReviewText';
import {
  CveEvidenceLinks,
  ReportPairLinks,
  UserComparisonLink,
  UserEvidenceLinks,
} from '../ReleaseEvidenceLinks/ReleaseEvidenceLinks';
import type { ReleaseEvidenceProps } from '../releaseSummaryTypes';

export function Outcome({ value }: { value: ReleaseOutcome }) {
  return (
    <span className="scan-release-summary__outcome" data-outcome={value}>
      {value}
    </span>
  );
}

function Rule({
  title,
  outcome,
  reason,
  children,
}: {
  title: string;
  outcome: ReleaseOutcome;
  reason: string;
  children: ReactNode;
}) {
  return (
    <li>
      <div className="scan-release-summary__line">
        <strong>{title}</strong>
        <Outcome value={outcome} />
      </div>
      <p>{reason}</p>
      <div className="scan-release-summary__line">{children}</div>
    </li>
  );
}

export function ReleaseRules({ decision, reports }: ReleaseEvidenceProps) {
  return (
    <>
      <details className="scan-compare__group">
        <summary>
          Политика: <code>{decision.policyVersion}</code>
        </summary>
        <p>Три правила A → B. Сводка не выдаёт допуск к релизу.</p>
      </details>
      <ul className="scan-release-summary__rules" role="list">
        <Rule title={releaseReviewRuleTitles.cve} {...decision.cve}>
          <CveEvidenceLinks decision={decision} reports={reports} />
        </Rule>
        <Rule title={releaseReviewRuleTitles.user} {...decision.user}>
          <UserEvidenceLinks decision={decision} reports={reports} />
        </Rule>
        <Rule title={releaseReviewRuleTitles.coverage} {...decision.coverage}>
          <ReportPairLinks reports={reports} label="Охват отчёта" />
        </Rule>
      </ul>
      {decision.noLongerDetected > 0 && decision.user.outcome === 'FAIL' ? (
        <p className="scan-release-summary__mixed">
          <strong>Записи «CVE × пакет» только в A: {decision.noLongerDetected}.</strong>
          <UserComparisonLink>USER перешёл на root</UserComparisonLink>
        </p>
      ) : null}
    </>
  );
}
