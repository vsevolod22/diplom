import { useEffect, useId, useState, type Ref } from 'react';
import { reportCheckReason } from '@/features/scans/report/coverageLabels';
import { scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanCheck, ScanStatus } from '@/shared/api/scans/scanTransport';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import {
  calculateSecurityScore,
  CONFIG_FINDING_WEIGHT,
  SECRET_SIGNAL_WEIGHT,
  VULNERABILITY_WEIGHTS,
  type SecurityScoreCheck,
  type SecurityScoreLimit,
  type SecurityScoreResult,
  type VulnerabilitySeverityCounts,
} from '../calculateSecurityScore';
import { MAX_CHECK_AGE_DAYS, MAX_DB_AGE_HOURS } from '../scoreFreshness';
import '../security-score.css';

const checkLabels: Record<ScanCheck, string> = {
  vuln: 'Уязвимости пакетов',
  secret: 'Возможные секреты',
  config: 'Конфигурация образа',
  sbom: 'Состав образа (SBOM)',
};

const outcomeLabels: Record<Exclude<SecurityScoreCheck['outcome'], 'checked'>, string> = {
  failed: 'Не удалось проверить',
  unsupported: 'Не поддерживается',
  skipped: 'Пропущено',
  not_authorized: 'Нет разрешения',
  'not-requested': 'Не запрашивалось',
  unknown: 'Нет опубликованного результата',
  pending: 'Ожидаем результат',
  incomplete: 'Нет достаточных данных для расчёта',
};

const limitLabels: Record<SecurityScoreLimit['reason'], string> = {
  'partial-scan': 'Сканирование завершилось частично',
  'scan-checks-unknown': 'Нет подтверждённого перечня проверок',
  'os-coverage-incomplete': 'Охват пакетов ОС не подтверждён',
  'node-coverage-incomplete': 'Охват пакетов Node.js не подтверждён',
  'check-time-unknown': 'Дата проверки не подтверждена',
  'check-too-old': `Проверка старше ${MAX_CHECK_AGE_DAYS} дней`,
  'db-freshness-unknown': 'Актуальность базы уязвимостей не подтверждена',
  'db-stale': 'База уязвимостей устарела',
  'db-expired': 'Истёк срок применимости базы уязвимостей',
  'high-vulnerability': 'Есть уязвимость уровня HIGH',
  'critical-or-unknown-vulnerability': 'Есть находка уровня CRITICAL или без известного уровня',
  'multiple-critical-or-unknown-vulnerabilities':
    'Три или больше находок уровня CRITICAL или без известного уровня',
  'possible-secrets': 'Есть сигналы возможных секретов',
};

const countLabels: Record<ScanCheck, string> = {
  vuln: 'Находок',
  secret: 'Сигналов',
  config: 'Замечаний по правилу root',
  sbom: 'Пакетов в инвентаре',
};

const dataLimits = new Set<SecurityScoreLimit['reason']>([
  'partial-scan',
  'scan-checks-unknown',
  'os-coverage-incomplete',
  'node-coverage-incomplete',
  'check-time-unknown',
  'check-too-old',
  'db-freshness-unknown',
  'db-stale',
  'db-expired',
]);

function scoreDescription(status: ScanStatus, result: SecurityScoreResult) {
  if (result.state === 'pending') {
    return 'Результаты ещё не опубликованы.';
  }

  if (status.state === 'failed') {
    return 'Сканирование завершилось с ошибкой. Индекс не рассчитан.';
  }

  if (status.state === 'cancelled') {
    return 'Сканирование отменено. Индекс не рассчитан.';
  }

  if (result.state === 'unavailable') {
    return 'Недостаточно данных для оценки.';
  }

  return 'Рассчитан по опубликованным результатам сканирования образа.';
}

function ScoreRing({
  score,
  describedBy,
  partialCoverage,
}: {
  score: number | null;
  describedBy: string;
  partialCoverage: boolean;
}) {
  const valueText =
    score === null ? undefined : partialCoverage ? `${score} из 100; охват неполный` : `${score} из 100`;

  return (
    <div
      className="security-score__ring"
      role={score === null ? undefined : 'meter'}
      aria-hidden={score === null ? true : undefined}
      aria-label={score === null ? undefined : 'Индекс безопасности образа'}
      aria-describedby={score === null ? undefined : describedBy}
      aria-valuemin={score === null ? undefined : 0}
      aria-valuemax={score === null ? undefined : 100}
      aria-valuenow={score ?? undefined}
      aria-valuetext={valueText}
      data-tone={score !== null && score >= 90 ? 'accent' : undefined}
      data-partial={partialCoverage ? 'true' : undefined}
    >
      <svg viewBox="0 0 84 84" aria-hidden="true" focusable="false">
        <circle className="security-score__track" cx="42" cy="42" r="37" />
        {score !== null && score > 0 ? (
          <circle
            className="security-score__fill"
            cx="42"
            cy="42"
            r="37"
            pathLength="100"
            strokeDasharray={`${score} 100`}
            transform="rotate(-90 42 42)"
          />
        ) : null}
      </svg>
      <span className="security-score__value" aria-hidden="true">
        <strong>{score ?? '—'}</strong>
        {score !== null ? <span>/ 100</span> : null}
      </span>
    </div>
  );
}

function ScoreSummary({ status, result }: { status: ScanStatus; result: SecurityScoreResult }) {
  const { entries } = scanCheckSnapshot(status);
  const gaps = result.checks.flatMap(({ check, outcome }) => {
    if (outcome === 'checked') {
      return [];
    }

    const checkResult = entries.find((entry) => entry.check === check)?.result;
    const reason = reportCheckReason(
      checkResult?.reason ?? checkResult?.errorCode,
      checkResult?.failureDetail,
    );
    const detail = reason && reason.code !== 'SCAN_FAILED' ? ` (${reason.label.toLowerCase()})` : '';

    return [
      {
        key: check,
        label: checkLabels[check],
        outcome: outcomeLabels[outcome].toLowerCase(),
        detail,
      },
    ];
  });
  const limits = [
    ...new Set(result.limits.filter(({ reason }) => dataLimits.has(reason)).map(({ reason }) => reason)),
  ];
  const visibleLimits = limits.filter((reason) => reason !== 'partial-scan' || gaps.length === 0);
  const totalOnly = result.vulnerabilitySeverity?.basis === 'total-only';
  const limited = result.score !== null && (gaps.length > 0 || limits.length > 0 || totalOnly);

  if (!limited) {
    return <p className="security-score__description">{scoreDescription(status, result)}</p>;
  }

  return (
    <div className="security-score__limits-summary">
      <p className="security-score__summary-verdict">
        <strong>Индекс с ограничениями</strong>
      </p>
      {gaps.length > 0 ? (
        <p className="security-score__summary-lead">В расчёте только проверки с результатом.</p>
      ) : null}
      {gaps.length > 0 || visibleLimits.length > 0 || totalOnly ? (
        <ul className="security-score__summary-list" aria-label="Что ограничивает индекс">
          {gaps.map((gap) => (
            <li key={gap.key}>
              <span className="security-score__summary-term">{gap.label}:</span> {gap.outcome}
              {gap.detail}
            </li>
          ))}
          {visibleLimits.map((reason) => (
            <li key={reason}>{limitLabels[reason]}</li>
          ))}
          {totalOnly ? <li>Уровни уязвимостей неизвестны — применён консервативный расчёт</li> : null}
        </ul>
      ) : null}
      <p className="security-score__summary-note">
        {gaps.length ? 'Без результата — 0 баллов: риск неизвестен, это не подтверждённый риск. ' : null}
        Не сравнивайте баллы отчётов с разным охватом.
      </p>
    </div>
  );
}

function ScoreDetails({
  result,
  detailsRef,
}: {
  result: SecurityScoreResult;
  detailsRef?: Ref<HTMLDetailsElement>;
}) {
  const { checks, limits, score, subtotal, vulnerabilitySeverity } = result;
  const ceiling = Math.min(100, ...limits.map((limit) => limit.maximum));
  const severityWeights = Object.entries(VULNERABILITY_WEIGHTS)
    .map(([severity, weight]) => `${severity}: ${weight}`)
    .join(' · ');

  return (
    <details className="security-score__details" ref={detailsRef}>
      <summary>Как рассчитан индекс</summary>
      <div className="security-score__explanation">
        <dl className="security-score__checks">
          {checks.map(({ check, outcome, count, weight, deduction, points }) => (
            <div key={check} className="security-score__check">
              <dt>{checkLabels[check]}</dt>
              <dd className="security-score__check-points">
                {score === null ? `Вес: ${weight}` : `${points} из ${weight} баллов`}
              </dd>
              <dd className="security-score__check-evidence">
                {count === null
                  ? outcomeLabels[outcome === 'checked' ? 'incomplete' : outcome]
                  : `${countLabels[check]}: ${count.toLocaleString('ru-RU')}`}
                {deduction > 0 ? ` · вычет ${deduction} б.` : null}
              </dd>
            </div>
          ))}
        </dl>
        {vulnerabilitySeverity?.basis === 'total-only' ? (
          <p>В статусе есть только число находок. Для каждой применён вес UNKNOWN, как у CRITICAL.</p>
        ) : null}
        {limits.length > 0 ? (
          <ul className="security-score__limits" aria-label="Ограничения индекса">
            {limits.map(({ reason, check, maximum }) => (
              <li key={`${reason}:${check ?? ''}`}>
                {check ? `${checkLabels[check]}: ` : null}
                {limitLabels[reason]}. Максимум: {maximum} из 100.
              </li>
            ))}
          </ul>
        ) : null}
        {score !== null ? (
          <p className="security-score__total">
            Сумма: {subtotal} из 100. Верхняя граница: {ceiling} из 100.
            <br />
            Индекс — меньшее из этих значений: <strong>{score} из 100</strong>.
          </p>
        ) : null}
        <ScanInfoDialog
          title={`Методика расчёта индекса v${result.version}`}
          triggerLabel="Вычеты и ограничения"
          description="За каждую находку вычитаются баллы в пределах веса проверки."
        >
          <h4 className="mt-4 font-semibold">Вычеты за одну находку</h4>
          <p>{severityWeights}</p>
          <p>
            Возможный секрет: {SECRET_SIGNAL_WEIGHT}; запуск от root: {CONFIG_FINDING_WEIGHT}. Сигналы
            секретов требуют ручной проверки.
          </p>
          <h4 className="mt-4 font-semibold">Актуальность данных</h4>
          <p>
            Для пакетов и секретов важна дата проверки. Для уязвимостей учитываются охват пакетов ОС и Node.js
            и актуальность базы. Возраст базы свыше {MAX_DB_AGE_HOURS} ч, просроченная публикация или истёкший
            срок применимости ограничивают балл.
          </p>
          <h4 className="mt-4 font-semibold">Что означает 100 баллов</h4>
          <p>
            При полной и актуальной проверке находок нет. Для SBOM важно наличие описи, количество пакетов на
            балл не влияет. В конфигурации учитывается только пользователь образа. Среда выполнения,
            Dockerfile и IaC вне индекса.
          </p>
        </ScanInfoDialog>
      </div>
    </details>
  );
}

export type SecurityScoreProps = {
  status: ScanStatus;
  counts?: VulnerabilitySeverityCounts;
  detailsRef?: Ref<HTMLDetailsElement>;
};

export function SecurityScore({ status, counts, detailsRef }: SecurityScoreProps) {
  const titleId = useId();
  const contextId = useId();
  const [asOf, setAsOf] = useState(Date.now);
  const result = calculateSecurityScore(status, { asOf, vulnerabilitySeverityCounts: counts });
  const checked = result.checks.filter(({ outcome }) => outcome === 'checked');
  const completedChecks = checked.length;
  const totalChecks = result.checks.length;
  const partialCoverage = result.score !== null && completedChecks < totalChecks;
  const completedPoints = checked.reduce((sum, check) => sum + check.points, 0);
  const completedWeight = checked.reduce((sum, check) => sum + check.weight, 0);
  const totalWeight = result.checks.reduce((sum, check) => sum + check.weight, 0);
  // Keep the capped full-scale index separate from the uncapped result for completed checks.
  const showBreakdown =
    result.score !== null && (completedWeight < totalWeight || result.score < completedPoints);

  useEffect(() => {
    function syncClock() {
      setAsOf(Date.now());
    }

    syncClock();
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', syncClock);

    return () => {
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [status]);

  useEffect(() => {
    if (result.refreshAt === null) {
      return;
    }

    const delay = Math.min(2_147_483_647, Math.max(0, result.refreshAt - Date.now()));
    const timer = window.setTimeout(() => setAsOf(Date.now()), delay);

    return () => window.clearTimeout(timer);
  }, [asOf, result.refreshAt]);

  return (
    <section className="security-score" aria-labelledby={titleId}>
      <header className="security-score__head">
        <ScoreRing score={result.score} describedBy={contextId} partialCoverage={partialCoverage} />
        <div className="security-score__body">
          <div className="security-score__title-row">
            <h3 className="security-score__title" id={titleId}>
              Индекс безопасности образа
            </h3>
            {partialCoverage ? (
              <span className="security-score__coverage-badge" data-score-coverage="partial">
                Неполный охват
              </span>
            ) : null}
          </div>
          <div className="security-score__summary" id={contextId}>
            {showBreakdown ? (
              <dl
                className="security-score__breakdown"
                aria-label="Расчёт по выполненным проверкам"
                data-score-breakdown=""
              >
                <div>
                  <dt>Проверок учтено</dt>
                  <dd>
                    {completedChecks} из {totalChecks}
                  </dd>
                </div>
                <div>
                  <dt>Баллы за выполненные проверки</dt>
                  <dd>
                    {completedPoints} из {completedWeight}
                  </dd>
                </div>
              </dl>
            ) : null}
            <ScoreSummary status={status} result={result} />
          </div>
          <span className="security-score__version">Методика v{result.version}</span>
        </div>
      </header>
      <ScoreDetails result={result} detailsRef={detailsRef} />
    </section>
  );
}
