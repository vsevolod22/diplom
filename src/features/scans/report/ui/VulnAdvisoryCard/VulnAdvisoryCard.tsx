import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { toast } from 'sonner';
import { AdvisoryTranslationPanel } from '@/features/advisory-translation';
import { hasTranslationText } from '@/shared/api/scans/advisoryTranslationContract';
import { isComparisonFindingId, type VulnFinding } from '@/shared/api/scans/scanTransport';
import { FIRST_CALCULATOR, validCvssVector } from '@/shared/api/scans/vulnAdvisory';
import {
  identifierLabel,
  vulnerabilityIdentifierKind,
} from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { AdvisoryV1 } from '@/shared/api/scans/vulnAdvisory';
import { imageVulnerabilityAdvice } from '../../model/findingAdvice';
import { vulnerabilityTriage } from '../../model/vulnerabilityTriage';
import { FindingAdviceDetails } from '../FindingAdviceDetails/FindingAdviceDetails';
import { ReportDetailsDialog } from '../ReportDetailsDialog/ReportDetailsDialog';
import { ScanDependencyPath, type ScanDependencyPathSource } from '../ScanDependencyPath/ScanDependencyPath';
import { VulnTaskCopy } from '../VulnTaskCopy/VulnTaskCopy';
import '@/features/scans/comparison/styles/scan-finding-followup.css';
import './vuln-advisory-card.css';

const severityLabels = {
  CRITICAL: 'Критическая оценка',
  HIGH: 'Высокая оценка',
  MEDIUM: 'Средняя оценка',
  LOW: 'Низкая оценка',
  UNKNOWN: 'Опасность неизвестна',
};
type PlainField = AdvisoryV1['assessments'][number]['title'];
const fieldLabels = {
  available: '',
  missing: 'Не предоставлено источником',
  invalid: 'Некорректные данные источника',
  redacted: 'Содержимое скрыто',
  truncated: 'Текст сокращён',
  unsupported: 'Формат не поддерживается',
  omitted: 'Не включено в отчёт',
};
function AdvisoryText({ label, field }: { label: string; field: PlainField }) {
  return (
    <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      <strong>{label}: </strong>
      {field.value ?? fieldLabels[field.state]}
      {field.value && field.state === 'truncated' ? ' · Текст сокращён' : ''}
      {field.redacted ? ' · чувствительные данные скрыты' : ''}
    </p>
  );
}

function CopyVector({ vector }: { vector: string }) {
  const latest = useRef(0);
  useLayoutEffect(
    () => () => {
      latest.current++;
    },
    [vector],
  );

  return (
    <>
      <button
        type="button"
        className="scan-a1__link"
        onClick={async () => {
          const attempt = ++latest.current;
          try {
            await navigator.clipboard.writeText(vector);

            if (attempt === latest.current) {
              toast.success('Вектор скопирован', { id: 'cvss-copy' });
            }
          } catch {
            if (attempt === latest.current) {
              toast.error('Не удалось скопировать', { id: 'cvss-copy' });
            }
          }
        }}
      >
        Копировать вектор CVSS 3.1
      </button>
    </>
  );
}

export function VulnAdvisoryCard({
  finding,
  pagePackageCount = 0,
  comparisonOrigin,
  dependencySource,
  analystReview,
}: {
  finding: VulnFinding;
  pagePackageCount?: number;
  comparisonOrigin?: { scanId: string; demo: boolean };
  dependencySource?: ScanDependencyPathSource | null;
  analystReview?: ReactNode;
}) {
  const advisory = finding.advisory;
  const hasRussianSource = advisory?.assessments.some(
    (item) => /^ru(?:-|$)/i.test(item.language ?? '') && hasTranslationText(item),
  );
  const translationIndex = hasRussianSource
    ? -1
    : (advisory?.assessments.findIndex(hasTranslationText) ?? -1);
  const identifierKind = vulnerabilityIdentifierKind(finding.cveId);
  const identifierName =
    identifierKind === 'debian-dla'
      ? 'Бюллетень Debian DLA (не CVE)'
      : identifierKind === 'debian-temp'
        ? 'Уведомление Debian (не CVE)'
        : identifierLabel(finding.cveId);
  const comparisonHref =
    identifierKind === 'cve' && comparisonOrigin && isComparisonFindingId(finding.findingId)
      ? `${comparisonOrigin.demo ? '/demo/scans/compare' : '/scans/compare'}?${new URLSearchParams({
          a: comparisonOrigin.scanId,
          finding: finding.findingId,
        })}`
      : null;
  const triage = vulnerabilityTriage(finding);
  const advice = imageVulnerabilityAdvice(finding);
  const criticalSource =
    finding.severity !== 'CRITICAL' && advisory?.assessments.some((item) => item.severity === 'CRITICAL');
  const calculator =
    identifierKind === 'cve' &&
    advisory?.assessments.some(
      (item) =>
        item.cvss?.version === '3.1' && item.cvss.vector !== null && validCvssVector(item.cvss.vector, '3.1'),
    );

  return (
    <li className="scan-vuln-row" data-severity={finding.severity}>
      <div className="scan-vuln-row__headline">
        <span className="scan-vuln-row__severity">{severityLabels[finding.severity]}</span>
        <div className="scan-vuln-row__identity">
          <strong className="scan-vuln-row__id">{finding.packageName}</strong>
          <span className="scan-vuln-row__identifier">
            {finding.cveId}
            {identifierKind !== 'cve' ? ` · ${identifierName}` : ''}
          </span>
        </div>
      </div>
      <dl className="scan-vuln-row__facts">
        <div>
          <dt>Версия в сборке</dt>
          <dd>{finding.installedVersion}</dd>
        </div>
        <div className="scan-vuln-row__fix">
          <dt>Версия с исправлением по данным сканера</dt>
          <dd>{triage.fixedVersion ?? 'Не указана'}</dd>
        </div>
      </dl>
      {pagePackageCount > 1 || triage.conflicts.length > 0 || criticalSource ? (
        <div className="scan-vuln-row__notices">
          {pagePackageCount > 1 ? <p>Пакетов с этим CVE на текущей странице: {pagePackageCount}.</p> : null}
          {triage.conflicts.length ? (
            <p className="scan-vuln-row__warning">Расхождения источников: {triage.conflicts.join(', ')}.</p>
          ) : null}
          {criticalSource ? (
            <p className="scan-vuln-row__warning">Один из источников считает уязвимость критической.</p>
          ) : null}
        </div>
      ) : null}

      <FindingAdviceDetails
        advice={advice}
        descriptionLabel={
          identifierKind === 'cve'
            ? 'Описание CVE'
            : identifierKind === 'debian-dla'
              ? 'Описание бюллетеня'
              : 'Описание уведомления'
        }
      />

      <div className="scan-vuln-row__action">
        {comparisonHref ? (
          <a
            className="scan-a1__link scan-vuln-row__followup"
            href={comparisonHref}
            aria-label={`Сравнить находку ${finding.cveId}: ${finding.ecosystem} / ${finding.packageName}`}
          >
            Сравнить находку
          </a>
        ) : null}
        <VulnTaskCopy finding={finding} />
      </div>

      <div className="scan-vuln-row__details-link">
        <ReportDetailsDialog
          triggerLabel="Подробности находки"
          title={`Подробности находки · ${finding.packageName}`}
          description={`${finding.cveId} · ${finding.ecosystem} · установлено ${finding.installedVersion}`}
        >
          <section className="report-details-dialog__section" aria-label="Расположение и версии">
            <h4>Расположение и версии</h4>
            <dl>
              <div>
                <dt>Где найдено</dt>
                <dd>{advice.where}</dd>
              </div>
              <div>
                <dt>Версия в сборке</dt>
                <dd>{finding.installedVersion}</dd>
              </div>
              <div>
                <dt>Версия с исправлением по данным сканера</dt>
                <dd>{triage.fixedVersion ?? 'Не указана'}</dd>
              </div>
            </dl>
          </section>

          <section className="report-details-dialog__section" aria-label="Сведения источников">
            <h4>Сведения источников</h4>
            {advisory && advisory.assessments.length > 1 ? (
              <p>
                Ниже — сведения каждого источника для этой находки. Оценка опасности и версия с исправлением
                могут поступать из разных источников.
              </p>
            ) : null}
            {finding.severitySources?.length ? (
              <p>
                Источники оценки:{' '}
                {finding.severitySources
                  .map((source) => (source === 'unknown' ? 'не указан' : source))
                  .join(', ')}
                .
              </p>
            ) : null}
            {triage.agreementUnknown ? <p>Согласованность источников неизвестна.</p> : null}
            {triage.fixedVersion !== null && !triage.hasMatchingFixAssessment ? (
              <p>В сохранённых источниках эта версия исправления не указана.</p>
            ) : null}
            {advisory?.limitations.length ? (
              <p>Ограничения источника: {advisory.limitations.join(', ')}</p>
            ) : null}
            <p>ID находки: {finding.findingId}</p>
            <p>Provenance: {finding.provenanceRef ?? 'не предоставлен'}</p>
          </section>

          <section className="report-details-dialog__section" aria-label="Описание уязвимости">
            <h4>Описание уязвимости</h4>
            {!advisory ? (
              <p>Описание не сохранено в отчёте.</p>
            ) : advisory.state === 'omitted' ? (
              <p>Описание не включено из-за ограничения объёма отчёта.</p>
            ) : (
              <>
                {advisory.assessments.length === 0 ? <p>Не предоставлено источником</p> : null}
                {advisory.assessments.map((item, index) => (
                  <div
                    key={`${item.source}-${item.provenanceRef}-${index}`}
                    className="report-details-dialog__subblock"
                    aria-label={`Источник ${item.source}`}
                  >
                    <p>
                      <strong>Источник: {item.source}</strong>
                      {item.provenanceRef !== finding.provenanceRef ? ` · ${item.provenanceRef}` : null}
                    </p>
                    {item.language ? <p>Язык источника: {item.language}</p> : null}
                    <AdvisoryText label="Заголовок" field={item.title} />
                    <AdvisoryText label="Описание" field={item.description} />
                    {index === translationIndex ? (
                      <AdvisoryTranslationPanel
                        findingId={finding.findingId}
                        vulnerabilityId={finding.cveId}
                        assessmentIndex={index}
                        assessment={item}
                      />
                    ) : null}
                    <p>
                      Оценка: {item.severity ?? 'не указана'} · Версия исправления:{' '}
                      {item.fixedVersion ?? 'не указана'}
                    </p>
                    {item.cvss ? (
                      <>
                        <p>
                          CVSS{' '}
                          {item.cvss.version ??
                            `${item.cvss.family}, версия: ${fieldLabels[item.cvss.versionState]}`}{' '}
                          · оценка источника: {item.cvss.reportedScore ?? fieldLabels[item.cvss.scoreState]} ·
                          оценка не пересчитывалась
                        </p>
                        <p style={{ overflowWrap: 'anywhere' }}>
                          Вектор: {item.cvss.vector ?? fieldLabels[item.cvss.vectorState]}
                        </p>
                        {item.cvss.version === '3.1' &&
                        item.cvss.vector &&
                        validCvssVector(item.cvss.vector, '3.1') ? (
                          <CopyVector vector={item.cvss.vector} />
                        ) : null}
                      </>
                    ) : (
                      <p>CVSS не предоставлен источником</p>
                    )}
                  </div>
                ))}
              </>
            )}
            {calculator ? (
              <p>
                <a
                  href={FIRST_CALCULATOR}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                >
                  FIRST · калькулятор CVSS 3.1
                </a>
              </p>
            ) : null}
          </section>

          <section className="report-details-dialog__section" aria-label="Слой пакета">
            <h4>Слой пакета</h4>
            <p>Не сохранён в этом отчёте.</p>
          </section>
        </ReportDetailsDialog>
      </div>

      {analystReview}

      {identifierKind === 'cve' && dependencySource ? (
        <ScanDependencyPath
          source={dependencySource}
          target={{
            ecosystem: finding.ecosystem,
            name: finding.packageName,
            version: finding.installedVersion,
          }}
          rowLabel={finding.cveId}
        />
      ) : null}
    </li>
  );
}
