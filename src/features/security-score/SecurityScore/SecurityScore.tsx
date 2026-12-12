import { useEffect, useId, useState } from 'react';
import type { ScanCheck, ScanStatus } from '@/shared/api/scans/scanTransport';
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

function scoreDescription(status: ScanStatus, result: SecurityScoreResult) {
  if (result.state === 'pending') return 'Результаты ещё не опубликованы.';
  if (status.state === 'failed') return 'Сканирование завершилось с ошибкой. Индекс не рассчитан.';
  if (status.state === 'cancelled') return 'Сканирование отменено. Индекс не рассчитан.';
  if (result.state === 'unavailable') return 'Недостаточно данных для оценки.';
  if (result.vulnerabilitySeverity?.basis === 'total-only') {
    return 'Уровни уязвимостей неизвестны. Применён консервативный расчёт.';
  }
  if (result.checks.some((check) => check.outcome !== 'checked') || result.limits.length > 0) {
    return 'В расчёте есть ограничения. Их причины указаны ниже.';
  }
  return 'Рассчитан по опубликованным результатам сканирования образа.';
}

function ScoreRing({ score }: { score: number | null }) {
  return (
    <div
      className="security-score__ring"
      role={score === null ? undefined : 'meter'}
      aria-hidden={score === null ? true : undefined}
      aria-label={score === null ? undefined : 'Индекс безопасности образа'}
      aria-valuemin={score === null ? undefined : 0}
      aria-valuemax={score === null ? undefined : 100}
      aria-valuenow={score ?? undefined}
      aria-valuetext={score === null ? undefined : `${score} из 100`}
      data-tone={score !== null && score >= 90 ? 'accent' : undefined}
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

function ScoreDetails({ result }: { result: SecurityScoreResult }) {
  const { checks, limits, score, subtotal, vulnerabilitySeverity } = result;
  const ceiling = Math.min(100, ...limits.map((limit) => limit.maximum));
  const severityWeights = Object.entries(VULNERABILITY_WEIGHTS)
    .map(([severity, weight]) => `${severity}: ${weight}`)
    .join(' · ');

  return (
    <details className="security-score__details">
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
        <p>
          Вычеты за одну находку в пределах веса проверки: {severityWeights}; возможный секрет:{' '}
          {SECRET_SIGNAL_WEIGHT}; замечание по root: {CONFIG_FINDING_WEIGHT}. Сигналы секретов требуют ручной
          проверки. SBOM подтверждает наличие инвентаря: число пакетов не меняет балл.
        </p>
        <p>
          Для проверок пакетов и секретов учитывается дата проверки. Для уязвимостей также проверяются охват
          пакетов ОС и Node.js и актуальность базы: возраст свыше {MAX_DB_AGE_HOURS} ч, просроченная
          публикация и истёкший срок применимости ограничивают балл.
        </p>
        <p>
          100 означает отсутствие находок в полном актуальном скане в пределах методики. Конфигурация
          оценивается по одному правилу пользователя образа. Среда выполнения, Dockerfile и IaC вне индекса.
        </p>
      </div>
    </details>
  );
}

export type SecurityScoreProps = { status: ScanStatus; counts?: VulnerabilitySeverityCounts };

export function SecurityScore({ status, counts }: SecurityScoreProps) {
  const titleId = useId();
  const [asOf, setAsOf] = useState(Date.now);
  const result = calculateSecurityScore(status, { asOf, vulnerabilitySeverityCounts: counts });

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
    if (result.refreshAt === null) return;
    const delay = Math.min(2_147_483_647, Math.max(0, result.refreshAt - Date.now()));
    const timer = window.setTimeout(() => setAsOf(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [asOf, result.refreshAt]);

  return (
    <section className="security-score" aria-labelledby={titleId}>
      <header className="security-score__head">
        <ScoreRing score={result.score} />
        <div className="security-score__body">
          <h3 className="security-score__title" id={titleId}>
            Индекс безопасности образа
          </h3>
          <p className="security-score__description">{scoreDescription(status, result)}</p>
          <span className="security-score__version">Методика v{result.version}</span>
        </div>
      </header>
      <ScoreDetails result={result} />
    </section>
  );
}
