import { ScanCheckFailure } from '@/features/scans/ui/ScanCheckFailure/ScanCheckFailure';
import type { ScanFinding, ScanResults } from '@/shared/api/scans/scanTransport';
import { reportCheckReason } from '../../../coverageLabels';
import type { SectionProps } from '../../../model/reportSectionModel';
import { imageSecretHiddenPath, imageSecretRule } from '../../../model/findingAdvice';
import { secretPageContent } from '../secretPageModel';

type Props = Pick<SectionProps, 'demo' | 'filter' | 'onResetFilter'> & { page: ScanResults };

export function SecretPage({ page, demo, filter, onResetFilter }: Props) {
  const { coverage, findings, hasSecret, showReset } = secretPageContent(page, demo, filter);

  return (
    <>
      {coverage?.reason && coverage.status !== 'checked' && coverage.status !== 'failed' ? (
        <p>{reportCheckReason(coverage.reason)?.label ?? 'Причина не описана'}.</p>
      ) : null}
      {coverage?.status === 'failed' ? (
        <ScanCheckFailure detail={coverage.failureDetail} reason={coverage.reason} />
      ) : coverage?.reason ? (
        <details className="scan-report-section__metadata">
          <summary>Код причины</summary>
          <p>{coverage.reason}</p>
        </details>
      ) : null}
      {hasSecret ? (
        <p className="report-v2__secret-guidance">Возможный секрет. Проверьте исходники и Dockerfile.</p>
      ) : null}
      {findings.length ? (
        <ul className="scan-report-inventory report-v2__secret-findings">
          {findings.map((finding, index) => (
            <SecretFinding key={finding.findingId} finding={finding} position={index + 1} />
          ))}
        </ul>
      ) : showReset ? (
        <p>
          Нет совпадений фильтра на загруженной странице.{' '}
          <button type="button" className="scan-a1__link" onClick={onResetFilter}>
            Сбросить фильтр
          </button>
        </p>
      ) : null}
    </>
  );
}

function SecretFinding({ finding, position }: { finding: ScanFinding; position: number }) {
  const rule = imageSecretRule(finding.ruleId);

  return (
    <li>
      <strong>
        {finding.category === 'secret' ? 'Возможный секрет' : 'Уязвимость'} · № {position}{' '}
        {'на этой странице'}
      </strong>
      <div className="report-v2__secret-location">
        <span>{finding.line == null ? 'Номер строки неизвестен' : `Строка ${finding.line}`}</span>
        <span>
          {rule.label}: <code>{rule.value}</code>
        </span>
      </div>
      <p className="report-v2__secret-path">{imageSecretHiddenPath}</p>
      <details>
        <summary>Подробности · правило и место находки</summary>
        <p>
          Правило: {rule.value} · категория: {finding.category}
        </p>
        <p>ID: {finding.findingId}</p>
      </details>
    </li>
  );
}
