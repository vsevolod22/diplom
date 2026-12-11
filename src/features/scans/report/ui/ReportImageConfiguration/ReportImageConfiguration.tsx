import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabels } from '../../coverageLabels';
import { imageConfigurationAdvice } from '../../model/findingAdvice';
import { FindingAdviceDetails } from '../FindingAdviceDetails/FindingAdviceDetails';

export function ReportImageConfiguration({ config }: { config: NonNullable<ScanStatus['config']> }) {
  return (
    <section
      id={reportSourceTargets.config}
      tabIndex={-1}
      aria-label="Настройки образа"
      className="scan-report-section"
    >
      <h3 id={reportSourceFocusId('config')} tabIndex={-1}>
        Пользователь образа (USER)
      </h3>
      {config.findings.length ? (
        <ul className="report-v2__config-findings">
          {config.findings.map((finding) => {
            const advice = imageConfigurationAdvice(finding);
            return (
              <li key={finding.findingId}>
                <strong>{advice.title}</strong>
                <FindingAdviceDetails advice={advice} />
                <details>
                  <summary>Подробности · данные сканера</summary>
                  <p>{finding.ruleId} · {finding.classification} · {finding.severity}</p>
                  <p>{finding.message}</p>
                  <p>{finding.recommendation}</p>
                  <p>ID: {finding.findingId}</p>
                </details>
              </li>
            );
          })}
        </ul>
      ) : config.config.outcome === 'checked' ? (
        <p>Настройки USER не указывают на запуск от root.</p>
      ) : (
        <p>{coverageLabels[config.config.outcome]} · {scanReasonLabel(config.config.reason)}</p>
      )}
      <details className="scan-a1__coverage-technical">
        <summary>Подробности проверки настроек</summary>
        <p>
          checks {config.checksVersion} · policy{' '}
          {config.resourcePolicyVersion}
        </p>
        <p>
          Правила: выполнено {config.completedRuleIds.length} / поддерживается{' '}
          {config.supportedRuleIds.length}
        </p>
        <p>Поддерживаемые правила: {config.supportedRuleIds.join(', ')}</p>
        <p>
          History: {config.history.reason}. Dockerfile:{' '}
          {config.dockerfile.reason}. IaC: {config.iac.reason}.
        </p>
        <p>
          {config.config.outcome === 'checked'
            ? 'Проверено поле USER в метаданных образа.'
            : 'Область проверки — поле USER в метаданных образа.'}{' '}
          Права работающего контейнера не проверялись.
        </p>
      </details>
    </section>
  );
}
