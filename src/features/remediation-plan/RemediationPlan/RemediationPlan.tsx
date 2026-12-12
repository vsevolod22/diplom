import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { hashKey, useQuery, type QueryKey } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { reportSourceTargets, type ReportSourceNavigate } from '@/features/report-sources/navigation';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { coverageLabels, vulnerabilityCoverageLabels } from '@/features/scans/report/coverageLabels';
import { verifyImageFix } from '@/features/scans/report/model/findingAdvice';
import { ReportPageSessionExpiryContext } from '@/features/scans/report/pageSession';
import { scanCheckSnapshot, scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import { isTerminalScanState } from '@/features/scan-status/state';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { isCveId, vulnerabilityIdentifierKind } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { isCompareDemoId } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { canonicalReferences } from '@/shared/api/scans/vulnAdvisory';
import { buildRemediationPlan, packageLocation, severityLabels, type PlanAction } from '../plan';
import { readRemediationEvidence, type Evidence } from '../readEvidence';
import { ScoreEvidence } from '@/features/security-score/scoreEvidence';
import '../remediation-plan.css';

export type RemediationPlanProps = {
  status: ScanStatus;
  transport: ScanTransport;
  scope: QueryKey;
  demo: boolean;
  onNavigateSource?: ReportSourceNavigate;
};

const ACTIONS_PER_VIEW = 5;

function SourceLink({
  category,
  reportPath,
  onNavigate,
}: {
  category: 'secret' | 'vuln' | 'config';
  reportPath: string;
  onNavigate?: ReportSourceNavigate;
}) {
  const hash = `#${reportSourceTargets[category]}`;
  return (
    <Link
      to={`${reportPath}${hash}`}
      onClick={(event) => {
        if (onNavigate && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          onNavigate(category);
        }
      }}
    >
      Открыть раздел отчёта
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

function PackageStep({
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
  onNavigate?: ReportSourceNavigate;
}) {
  const [target] = action.targets;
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
                  <Link to={`${comparePath}?${new URLSearchParams({ a: scanId, finding: findingIds[0] })}`}>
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

function OtherStep({
  action,
  reportPath,
  onNavigate,
}: {
  action: Exclude<PlanAction, { kind: 'package' }>;
  reportPath: string;
  onNavigate?: ReportSourceNavigate;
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

function missingCoverage(status: ScanStatus, check: 'vuln' | 'secret' | 'config') {
  const { requested, entries } = scanCheckSnapshot(status);
  const outcome = entries.find((entry) => entry.check === check)?.outcome;
  if (outcome) return outcome === 'checked' ? 'Не хватает подтверждённых данных' : coverageLabels[outcome];
  return requested.length && !requested.includes(check) ? 'Не запрашивалось' : 'Исход не подтверждён';
}

function evidenceCoverage(status: ScanStatus, check: 'vuln' | 'secret', evidence: Evidence<unknown>) {
  if (evidence.state === 'complete' || evidence.state === 'limited') {
    return evidence.state === 'limited'
      ? `Рассмотрено ${evidence.rows.length} из ${evidence.total} · достигнут лимит плана`
      : `Рассмотрено ${evidence.rows.length} из ${evidence.total}`;
  }
  if (evidence.state === 'error') return 'Не удалось подтвердить страницы отчёта';
  return missingCoverage(status, check);
}

function PlanContents({ status, transport, demo, scope, onNavigateSource }: RemediationPlanProps) {
  const instance = useId();
  const [visibleCount, setVisibleCount] = useState(ACTIONS_PER_VIEW);
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    if (visibleCount > ACTIONS_PER_VIEW) {
      const firstAdded = list.current?.children.item(visibleCount - ACTIONS_PER_VIEW);
      firstAdded?.querySelector('h4')?.focus();
    }
  }, [visibleCount]);
  const onAccessLost = useContext(ReportPageSessionExpiryContext);
  const report = useQuery({
    queryKey: [...scope, 'remediation-plan', demo, status, instance],
    queryFn: ({ signal }) => readRemediationEvidence(status, transport, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const accessError = report.error instanceof ScanAccessError ? report.error : null;
  useEffect(() => {
    if (accessError && !demo) onAccessLost?.(accessError);
  }, [accessError, demo, onAccessLost]);

  if (report.isPending) return <p role="status">Читаем сохранённые находки…</p>;
  if (report.isError) return <p role="status">Доступ к сохранённым данным отчёта утрачен.</p>;

  const { vuln, secrets } = report.data;
  const actions = buildRemediationPlan(
    status,
    'rows' in vuln ? vuln.rows : [],
    'rows' in secrets ? secrets.rows : [],
  );
  const paths = scanWorkspacePaths(demo);
  const reportPath = `${paths.list}/${encodeURIComponent(status.scanId)}`;
  const config = status.config?.config;
  const vulnStatus = status.perCheck?.vuln;
  const navigateSource = demo ? undefined : onNavigateSource;
  return (
    <>
      {vuln.state === 'complete' ? <ScoreEvidence status={status} rows={vuln.rows} /> : null}
      {actions.length ? (
        <ol className="remediation-plan__actions" ref={list}>
          {actions.slice(0, visibleCount).map((action) => (
            <li
              key={
                action.kind === 'package'
                  ? JSON.stringify([action.ecosystem, action.packageName, action.installedVersion])
                  : action.kind === 'config'
                    ? action.finding.findingId
                    : action.kind
              }
            >
              {action.kind === 'package' ? (
                <PackageStep
                  action={action}
                  reportPath={reportPath}
                  comparePath={paths.compare}
                  scanId={status.scanId}
                  limited={vuln.state === 'limited'}
                  exactLinks={!demo || isCompareDemoId(status.scanId)}
                    onNavigate={navigateSource}
                />
              ) : (
                  <OtherStep action={action} reportPath={reportPath} onNavigate={navigateSource} />
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p role="status">
          {'rows' in vuln || 'rows' in secrets || config?.outcome === 'checked'
            ? 'В рассмотренных данных нет находок для плана. Охват проверки указан ниже.'
            : 'Недостаточно данных для плана. Отсутствие находок не подтверждено. Охват проверки указан ниже.'}
        </p>
      )}
      {actions.length > visibleCount ? (
        <button
          className="remediation-plan__button"
          type="button"
          onClick={() => setVisibleCount((count) => count + ACTIONS_PER_VIEW)}
        >
          Показать ещё {Math.min(ACTIONS_PER_VIEW, actions.length - visibleCount)}
        </button>
      ) : null}
      {actions.length ? (
        <div className="remediation-plan__verification">
          <strong>После изменений</strong>
          <p>{verifyImageFix}</p>
          <Link to={paths.create}>Открыть новую проверку образа</Link>
        </div>
      ) : null}
      <div className="remediation-plan__coverage">
        <strong>Охват плана</strong>
        <dl>
          <div>
            <dt>Уязвимости пакетов</dt>
            <dd>{evidenceCoverage(status, 'vuln', vuln)}</dd>
          </div>
          <div>
            <dt>Возможные секреты</dt>
            <dd>{evidenceCoverage(status, 'secret', secrets)}</dd>
          </div>
          <div>
            <dt>Пользователь образа (USER)</dt>
            <dd>
              {config?.outcome === 'checked'
                ? `Рассмотрено ${status.config?.findings.length ?? 0}`
                : config
                  ? coverageLabels[config.outcome]
                  : missingCoverage(status, 'config')}
            </dd>
          </div>
          {vulnStatus?.outcome === 'checked' || vulnStatus?.os || vulnStatus?.node
            ? (['os', 'node'] as const).map((kind) => {
                const part = vulnStatus[kind];
                return (
                  <div key={kind}>
                    <dt>{vulnerabilityCoverageLabels[kind]}</dt>
                    <dd>
                      {part?.outcome === 'checked'
                        ? coverageLabels.checked
                        : part
                          ? scanReasonLabel(part.reason)
                          : 'Охват неизвестен'}
                    </dd>
                  </div>
                );
              })
            : null}
        </dl>
        <p>
          План относится к проверенному образу{status.platform ? ` (${status.platform})` : ''}. Dockerfile,
          IaC и права запущенного контейнера здесь не проверялись.
        </p>
        {vuln.state === 'error' || secrets.state === 'error' ? (
          <button
            className="remediation-plan__button"
            type="button"
            disabled={report.isFetching}
            onClick={() => void report.refetch()}
          >
            {report.isFetching ? 'Повторяем чтение…' : 'Повторить чтение отчёта'}
          </button>
        ) : null}
      </div>
    </>
  );
}

function PlanDisclosure(props: RemediationPlanProps) {
  const contentId = useId();
  const [open, setOpen] = useState(false);
  return (
    <section className="remediation-plan" aria-labelledby={`${contentId}-heading`}>
      <div className="remediation-plan__heading">
        <div>
          <h3 id={`${contentId}-heading`}>План исправлений</h3>
          <p>
            {props.demo ? 'По демонстрационному отчёту' : 'По сохранённым находкам'} · сначала самое срочное
          </p>
        </div>
        <button
          className="remediation-plan__button"
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Свернуть план' : 'Показать план'}
        </button>
      </div>
      <div id={contentId} className="remediation-plan__body" hidden={!open}>
        {open ? <PlanContents {...props} /> : null}
      </div>
    </section>
  );
}

export function RemediationPlan(props: RemediationPlanProps) {
  const { demo, scope, status, transport } = props;
  const currentOwner = useSyncExternalStore(
    subscribeScanSession,
    () => {
      if (demo || scope[0] !== 'live-scans') return true;
      const { generation, subject } = scanSession();
      return !!subject && generation === scope[1] && subject === scope[2];
    },
    () => demo,
  );
  if (!currentOwner || !isTerminalScanState(status.state)) return null;
  return <PlanDisclosure key={hashKey([demo, scope, status, transport.kind])} {...props} />;
}
