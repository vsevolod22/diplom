import { useState, type ReactNode } from 'react';
import { AdvisoryTranslationPanel } from '@/features/advisory-translation';
import { hasTranslationText } from '@/shared/api/scans/advisoryTranslationContract';
import { isComparisonFindingId, type VulnFinding } from '@/shared/api/scans/scanTransport';
import { canonicalReferences, FIRST_CALCULATOR, validCvssVector } from '@/shared/api/scans/vulnAdvisory';
import {
  identifierLabel,
  vulnerabilityIdentifierKind,
} from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { AdvisoryV1 } from '@/shared/api/scans/vulnAdvisory';
import { vulnerabilityQueues, vulnerabilityTriage } from '../../model/vulnerabilityTriage';
import { ScanDependencyPath, type ScanDependencyPathSource } from '../ScanDependencyPath/ScanDependencyPath';
import { VulnTaskCopy } from '../VulnTaskCopy/VulnTaskCopy';
import '@/features/scans/comparison/styles/scan-finding-followup.css';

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
  const [message, setMessage] = useState('');
  return (
    <>
      <button
        type="button"
        className="scan-a1__link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(vector);
            setMessage('Вектор скопирован');
          } catch {
            setMessage('Не удалось скопировать; выделите вектор вручную');
          }
        }}
      >
        Копировать вектор CVSS 3.1
      </button>
      <span role="status">{message}</span>
    </>
  );
}
function nextStep(finding: VulnFinding, fixedVersion: string | null) {
  const { advisory } = finding;
  if (advisory?.conflicts.includes('fixedVersion')) return 'Сравните версии в бюллетенях источников.';
  if (fixedVersion === null) return 'Уточните версию исправления у поставщика.';
  if (!advisory) return 'Сверьте исправление с поставщиком: данные источников неполны или расходятся.';
  if (advisory.conflictState === 'unknown') return 'Проверьте указанную версию по бюллетеню поставщика.';
  return 'Проверьте совместимость обновления пакета и повторно просканируйте пересобранный образ.';
}

export function VulnAdvisoryCard({
  finding,
  comparisonOrigin,
  dependencySource,
  analystReview,
}: {
  finding: VulnFinding;
  comparisonOrigin?: { scanId: string; demo: boolean };
  dependencySource?: ScanDependencyPathSource | null;
  analystReview?: ReactNode;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const advisory = finding.advisory;
  const hasRussianSource = advisory?.assessments.some(
    (item) => /^ru(?:-|$)/i.test(item.language ?? '') && hasTranslationText(item),
  );
  const translationIndex = hasRussianSource ? -1 : (advisory?.assessments.findIndex(hasTranslationText) ?? -1);
  const identifierKind = vulnerabilityIdentifierKind(finding.cveId);
  const identifierName =
    identifierKind === 'debian-dla'
      ? 'Бюллетень Debian DLA (не CVE)'
      : identifierKind === 'debian-temp'
        ? 'Уведомление Debian (не CVE)'
        : identifierLabel(finding.cveId);
  const references = identifierKind === 'cve' ? canonicalReferences(finding.cveId) : [];
  const comparisonHref =
    identifierKind === 'cve' && comparisonOrigin && isComparisonFindingId(finding.findingId)
      ? `${comparisonOrigin.demo ? '/demo/scans/compare' : '/scans/compare'}?${new URLSearchParams({
          a: comparisonOrigin.scanId,
          finding: finding.findingId,
        })}`
      : null;
  const triage = vulnerabilityTriage(finding);
  const severityConflict = advisory?.conflicts.includes('severity');
  const fixConflict = advisory?.conflicts.includes('fixedVersion');
  const criticalSource =
    finding.severity !== 'CRITICAL' && advisory?.assessments.some((item) => item.severity === 'CRITICAL');
  const calculator =
    references.length > 0 &&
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
          <dt>Установлено</dt>
          <dd>{finding.installedVersion}</dd>
        </div>
        <div className="scan-vuln-row__fix">
          <dt>
            {fixConflict ? 'Версия исправления · источники расходятся' : 'Версия исправления по отчёту'}
          </dt>
          <dd>{triage.fixedVersion ?? 'источник не указал'}</dd>
        </div>
      </dl>
      {criticalSource || severityConflict ? (
        <p className="scan-vuln-row__warning">
          {criticalSource
            ? 'Один из источников считает уязвимость критической.'
            : 'Источники по-разному оценивают опасность.'}
        </p>
      ) : null}

      <div className="scan-vuln-row__action">
        <p>
          <strong>Приоритет разбора: {vulnerabilityQueues[triage.queue]}.</strong>{' '}
          {triage.queue === 'conflict' ? (
            <>
              Расхождения: {triage.conflicts.join(', ')}. Источники по этим полям в сохранённых оценках:{' '}
              {triage.conflictSources.join(', ') || 'не указаны'}.
            </>
          ) : (
            <>
              {finding.severity === 'UNKNOWN' ? 'Оценка сканера неизвестна' : `Оценка сканера: ${finding.severity}`}.
              Источники сохранённых оценок опасности:{' '}
              {triage.severityAssessmentSources.join(', ') || 'не указаны'}.
            </>
          )}{' '}
          {finding.severity !== 'UNKNOWN' ? 'Источник основной оценки не указан отдельно. ' : null}
          {triage.fixedVersion === null ? (
            'В сохранённой строке версия исправления не указана.'
          ) : triage.hasMatchingFixAssessment ? (
            <>
              Эту версию сообщают сохранённые оценки. Известные источники этих оценок:{' '}
              {triage.fixSources.join(', ') || 'не указаны'}.
            </>
          ) : (
            'Версия указана в строке отчёта, но не найдена в сохранённых оценках источников.'
          )}{' '}
          {triage.agreementUnknown
            ? `Данных недостаточно, чтобы исключить ${triage.queue === 'conflict' ? 'другие ' : ''}расхождения.`
            : null}
        </p>
        <p>
          <strong>Следующий шаг.</strong> {nextStep(finding, triage.fixedVersion)}
        </p>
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

      {analystReview}

      {identifierKind === 'cve' && dependencySource ? (
        <ScanDependencyPath
          source={dependencySource}
          target={{ ecosystem: finding.ecosystem, name: finding.packageName, version: finding.installedVersion }}
          rowLabel={finding.cveId}
        />
      ) : null}

      <details
        className="scan-vuln-row__details"
        onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
      >
        <summary>Подробности · описание уязвимости и источники</summary>
        <p>
          <strong>Почему важно.</strong> Установленный пакет совпал с записью об уязвимости. Это не
          доказательство эксплуатации: применимость к вашему приложению нужно проверить отдельно.
        </p>
        <p>Тип пакета: {finding.ecosystem}</p>
        <p>
          {identifierName}: {finding.cveId}
        </p>
        <p>Оценка сканера: {finding.severity}.</p>
        <p>
          Сводный список источников оценок:{' '}
          {finding.severitySources
            ?.map((source) => (source === 'unknown' ? 'неустановленный источник' : source))
            .join(', ') || 'не предоставлен'}.
        </p>
        {triage.agreementUnknown ? <p>По отчёту нельзя установить согласованность всех источников.</p> : null}
        <p>
          {triage.fixedVersion !== null
            ? 'Версия исправления относится к пакету и не определяет Docker-тег. Результат обновления проверяют повторным сканированием образа.'
            : 'Если версия не указана в отчёте, это не означает, что исправления нет.'}
        </p>
        {advisory?.conflicts.length ? <p>Поля с расхождениями: {advisory.conflicts.join(', ')}</p> : null}
        {advisory?.limitations.length ? (
          <p>Ограничения источника: {advisory.limitations.join(', ')}</p>
        ) : null}
        <p>ID находки: {finding.findingId}</p>
        <p>Provenance: {finding.provenanceRef ?? 'не предоставлен'}</p>
        {!advisory ? (
          <p>Описание уязвимости недоступно: исторический отчёт без advisory.</p>
        ) : advisory.state === 'omitted' ? (
          <p>Описание не включено из-за ограничения объёма отчёта.</p>
        ) : (
          <>
            {advisory.assessments.length === 0 ? <p>Не предоставлено источником</p> : null}
            {advisory.assessments.map((item, index) => (
              <div
                key={`${item.source}-${item.provenanceRef}-${index}`}
                aria-label={`Источник ${item.source}`}
              >
                <p>
                  <strong>Источник: {item.source}</strong> · {item.provenanceRef}
                </p>
                <p>Язык источника: {item.language ?? 'не указан'} · оригинальный текст источника</p>
                <AdvisoryText label="Заголовок" field={item.title} />
                <AdvisoryText label="Описание" field={item.description} />
                {detailsOpen && index === translationIndex ? (
                  <AdvisoryTranslationPanel
                    findingId={finding.findingId}
                    vulnerabilityId={finding.cveId}
                    assessmentIndex={index}
                    assessment={item}
                  />
                ) : null}
                <p>
                  Severity источника: {item.severity ?? 'не предоставлена'} · исправление источника:{' '}
                  {item.fixedVersion ?? 'не предоставлено'}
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

        {references.length > 0 ? (
          <>
            <p>Канонические адреса CVE.org и NVD: наличие записи и её содержимое не проверены.</p>
            <ul>
              {references.map((ref) => (
                <li key={ref.authority}>
                  <a href={ref.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
                    {ref.authority === 'cve' ? 'CVE.org' : 'NVD'} · открыть запись
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {calculator ? (
          <p>
            <a href={FIRST_CALCULATOR} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              FIRST · калькулятор CVSS 3.1
            </a>{' '}
            · базовый инструмент без автозаполнения; вставьте проверенный вектор вручную.
          </p>
        ) : null}
        {identifierKind === 'debian-temp' ? (
          <p>Временный Debian advisory ID, не CVE. Сопоставленные внешние ссылки не предоставлены.</p>
        ) : identifierKind === 'debian-dla' ? (
          <p>
            Бюллетень Debian DLA — не идентификатор CVE. Сопоставление с CVE/NVD не выполнялось; сведения
            источника приведены отдельно.
          </p>
        ) : identifierKind === 'cve' ? (
          <p>Проверенный русский источник для этой CVE недоступен. Ссылка БДУ не подтверждена.</p>
        ) : (
          <p>Тип идентификатора не определён; внешние ссылки не сопоставлялись.</p>
        )}
      </details>

      <details className="scan-vuln-row__details">
        <summary>Слой пакета</summary>
        <p><strong>Не сохранён в этом отчёте</strong></p>
        <p>
          В отчёте нет подтверждённой привязки этого пакета к слою образа. Ни список слоёв образа,
          ни сведения о зависимостях в SBOM не позволяют её восстановить.
        </p>
      </details>
    </li>
  );
}
