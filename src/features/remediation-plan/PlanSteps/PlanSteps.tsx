import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { reportSourceTargets, type ReportSourceNavigate } from '@/features/report-sources/navigation';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { isCveId, vulnerabilityIdentifierKind } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { canonicalReferences } from '@/shared/api/scans/vulnAdvisory';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';
import { packageLocation, severityLabels, type PlanAction } from '../plan';

function SourceLink({
  category,
  reportPath,
  onNavigate,
}: {
  category: 'secret' | 'vuln' | 'config';
  reportPath: string;
  onNavigate?: ReportSourceNavigate | null;
}) {
  const hash = `#${reportSourceTargets[category]}`;
  const [blocked, setBlocked] = useState(false);
  useErrorToast(blocked ? 'Не удалось открыть раздел. Проверьте статус отчёта.' : null);

  return (
    <Link
      to={`${reportPath}${hash}`}
      aria-disabled={onNavigate === null || undefined}
      onClick={(event) => {
        if (onNavigate === undefined || !isSameTabLinkClick(event)) {
          return;
        }

        event.preventDefault();

        if (onNavigate) {
          setBlocked(!onNavigate(category));
        }
      }}
      onBlur={() => setBlocked(false)}
    >
      {onNavigate === null ? 'Переход недоступен: обновляем статус…' : 'Открыть раздел отчёта'}
    </Link>
  );
}

function PublicAdvisoryLink({ id }: { id: string }) {
  const kind = vulnerabilityIdentifierKind(id);
  const url =
    kind === 'cve'
      ? canonicalReferences(id)[0]?.url
      : kind
        ? `https://security-tracker.debian.org/tracker/${id}`
        : undefined;

  return url ? <a href={url}>Бюллетень {id}</a> : null;
}

export function PackageStep({
  action,
  reportPath,
  comparePath,
  scanId,
  limited,
  exactLinks,
  onNavigate,
}: {
  action: Extract<PlanAction, { kind: 'package' }>;
  reportPath: string;
  comparePath: string;
  scanId: string;
  limited: boolean;
  exactLinks: boolean;
  onNavigate?: ReportSourceNavigate | null;
}) {
  const [target] = action.targets;
  const { key: findingsVisit } = useLocation();
  const conflicts = action.advisories.some(({ conflict }) => conflict);
  const missing = action.advisories.filter(({ version }) => version === null).length;
  const hasTarget = action.targets.length === 1 && !conflicts;

  return (
    <>
      <header>
        <h4 tabIndex={-1}>
          Пакет <code translate="no">{action.packageName}</code>
        </h4>
        <span className="remediation-plan__badge" data-severity={action.severity}>
          Опасность: {severityLabels[action.severity].toLowerCase()}
        </span>
      </header>
      <p className="remediation-plan__context">
        {action.ecosystem} · установлено <code translate="no">{action.installedVersion}</code>
      </p>
      {hasTarget ? (
        <p>
          {missing > 0
            ? 'Только для части находок сканер указал версию '
            : limited
              ? 'Для прочитанных находок сканер указал версию '
              : 'Сверьте ветку пакета по бюллетеню и обновите до указанной сканером версии '}
          <strong>
            <code translate="no">{target}</code>
          </strong>
          .{limited ? ' Перед обновлением сверьте остальные записи пакета в полном отчёте.' : ''}
          {missing > 0
            ? ' Общая версия исправления не подтверждена. Сверьте ветку пакета и все бюллетени перед обновлением.'
            : ''}
        </p>
      ) : (
        <p>
          {conflicts ? 'Сохранённые источники расходятся по версии исправления. ' : null}
          {action.targets.length > 1
            ? 'Для разных бюллетеней указаны разные версии. Сверьте их и подберите версию, закрывающую все перечисленные находки.'
            : 'Общая версия для обновления не подтверждена. Сверьте бюллетени и поддержку своей ветки пакета.'}
        </p>
      )}
      <p>{packageLocation(action)}</p>
      <details className="remediation-plan__evidence">
        <summary>Идентификаторы и проверка ({action.advisories.length})</summary>
        <ul>
          {action.advisories.map(({ id, severity, version, conflict, findingIds }) => (
            <li key={id}>
              <p>
                <strong>
                  <code translate="no">{id}</code>
                </strong>{' '}
                · {severityLabels[severity].toLowerCase()}
                {' · '}
                {version ? (
                  <>
                    версия по отчёту: <code translate="no">{version}</code>
                  </>
                ) : conflict ? (
                  'расхождение версий'
                ) : (
                  'версия не подтверждена'
                )}
              </p>
              <div className="remediation-plan__links">
                {findingIds.map((findingId) =>
                  exactLinks ? (
                    <Link
                      key={findingId}
                      state={{ findingsVisit }}
                      to={`${reportPath}${scanReportEvidenceHash({ kind: 'vuln', findingId })}`}
                    >
                      Находка <code translate="no">{findingId}</code>
                    </Link>
                  ) : (
                    <code key={findingId} translate="no">
                      {findingId}
                    </code>
                  ),
                )}
                <PublicAdvisoryLink id={id} />
                {exactLinks && isCveId(id) ? (
                  <Link
                    aria-label={`Сравнить с новой проверкой: ${action.packageName}, ${id}`}
                    to={`${comparePath}?${new URLSearchParams({ a: scanId, finding: findingIds[0] })}`}
                  >
                    Сравнить с новой проверкой
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </details>
      {limited || !exactLinks ? (
        <SourceLink category="vuln" reportPath={reportPath} onNavigate={onNavigate} />
      ) : null}
    </>
  );
}

export function OtherStep({
  action,
  reportPath,
  onNavigate,
}: {
  action: Exclude<PlanAction, { kind: 'package' }>;
  reportPath: string;
  onNavigate?: ReportSourceNavigate | null;
}) {
  const source = (category: 'config' | 'secret' | 'vuln') => (
    <SourceLink category={category} reportPath={reportPath} onNavigate={onNavigate} />
  );

  if (action.kind === 'os-eol') {
    return (
      <>
        <header>
          <h4 tabIndex={-1}>Замените базовый образ с ОС вне поддержки</h4>
        </header>
        <p>
          Проверка отметила окончание поддержки ОС. Выберите поддерживаемую ветку базового образа,
          пересоберите и повторите проверку системных пакетов.
        </p>
        {source('vuln')}
      </>
    );
  }

  if (action.kind === 'config') {
    const { finding, advice } = action;

    return (
      <>
        <header>
          <h4 tabIndex={-1}>{advice.title}</h4>
        </header>
        <p>{advice.action}</p>
        <p className="remediation-plan__context">
          <code translate="no">{finding.ruleId}</code> · <code translate="no">{finding.location}</code> · ID{' '}
          <code translate="no">{finding.findingId}</code>
        </p>
        <div className="remediation-plan__links">
          {source('config')}
          {advice.links.map(({ url, label }) => (
            <a key={url} href={url}>
              {label}
            </a>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <header>
        <h4 tabIndex={-1}>Проверьте возможные секреты</h4>
        <span className="remediation-plan__badge" data-severity="CRITICAL">
          Сначала
        </span>
      </header>
      <p>{action.action} Затем повторите поиск секретов для нового образа.</p>
      <p className="remediation-plan__context">
        Действительность совпадений не проверена. Пути и значения скрыты.
      </p>
      <details className="remediation-plan__evidence">
        <summary>Совпадения по правилам ({action.count})</summary>
        <ul>
          {Array.from(action.rules, ([rule, rows]) => (
            <li key={rule ?? 'hidden'}>
              <p>
                {rule ? (
                  <>
                    Правило <code translate="no">{rule}</code>
                  </>
                ) : (
                  'Код правила скрыт'
                )}
              </p>
              <ul>
                {rows.map(({ findingId, line }, index) => (
                  <li key={findingId ?? index}>
                    {findingId ? <code translate="no">{findingId}</code> : 'ID скрыт'} ·{' '}
                    {line === null ? 'строка неизвестна' : `строка ${line}`}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </details>
      {source('secret')}
    </>
  );
}
