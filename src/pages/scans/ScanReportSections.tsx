import { useCallback, useContext, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { hashKey, QueryClientContext } from '@tanstack/react-query';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import '@/features/scans/scan-journey-motion.css';
import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { isTerminalScanState } from '@/features/scan-status/state';
import { scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import { ScanCheckFailure } from '@/features/scans/ScanCheckFailure';
import {
  normalizeReportQuery,
  ReportViewContractError,
  reportViewIdentity,
} from '@/shared/api/scans/reportView';
import type { SbomReportQuery, SecretReportQuery, VulnReportQuery } from '@/shared/api/scans/reportView';
import {
  SbomReportControls,
  SecretReportControls,
  UnsupportedReportControls,
  VulnReportControls,
} from './ReportViewControls';
import { cveMetadataIdentity, hasCveMetadata, savedDbAge } from '@/shared/api/scans/cveDbMetadata';
import type {
  ScanResults,
  ScanSbom,
  ScanStatus,
  ScanTransport,
  ScanVuln,
} from '@/shared/api/scans/scanTransport';
import { SbomExportButton } from './SbomExportButton';
import { CursorReportPager, ReportIdentityError } from './CursorReportPager';
import { fingerprintReportRows } from './reportRowFingerprint';
import type { PageDescription } from './CursorReportPager';
import { VulnAdvisoryCard } from './VulnAdvisoryCard';
import { VulnerabilityReportModes } from './VulnerabilityReportModes';
import { vulnerabilityReportAccessLost } from '@/features/saved-report';
import { ScanDependencyPath, type ScanDependencyPathSource } from './ScanDependencyPath';
import { ReportCount } from '@/features/scans/report/ui/ReportCount';
import {
  countVulnerabilityIdentifiers,
  identifierCountLabel,
} from '@/shared/api/scans/publicVulnerabilityIdentifiers';

type Props = {
  status: ScanStatus;
  transport: ScanTransport;
  scope: readonly (string | number)[];
  demo: boolean;
  filter: string;
  onResetFilter: () => void;
};
const outcomes = {
  checked: 'Выполнено',
  failed: 'Сбой · не проверено',
  unsupported: 'Не поддерживается',
  skipped: 'Пропущено',
  not_authorized: 'Нет разрешения',
};

function matchesTarget(status: ScanStatus, page: { image: string; platform: string }) {
  return (
    !!status.digest &&
    page.image.endsWith(`@${status.digest}`) &&
    page.platform === status.platform &&
    page.image === (status.imageReference ?? `registry-1.docker.io/library/alpine@${status.digest}`)
  );
}
function checkVersion(
  status: ScanStatus,
  check: 'vuln' | 'sbom',
  page: { checkedAt: string; scannerVersion: string },
  count: number,
) {
  const result = status.perCheck?.[check];
  if (
    result?.outcome !== 'checked' ||
    (result.checkedAt && result.checkedAt !== page.checkedAt) ||
    (result.scannerVersion && result.scannerVersion !== page.scannerVersion) ||
    (check === 'vuln' && result.findingCount != null && result.findingCount !== count) ||
    (check === 'sbom' && result.componentCount != null && result.componentCount !== count)
  )
    throw new ReportIdentityError();
}

function useDependencySource(
  { status, transport, demo, scope }: Props,
  identity: string,
): ScanDependencyPathSource | null {
  const client = useContext(QueryClientContext);
  const reportInstance = useId();
  const statusKey = useMemo(
    () => (demo ? ['scan', 'fixture', status.scanId] : [...scope, 'scan', status.scanId]),
    [demo, scope, status.scanId],
  );
  const read = transport.dependencies;
  const getCurrent = useCallback(() => {
    if (!read || !client) return false;
    if (!demo && scope[0] === 'live-scans') {
      const session = scanSession();
      if (session.generation !== scope[1] || session.subject !== scope[2]) return false;
    }
    const current = client.getQueryState<ScanStatus>(statusKey);
    return (
      current?.data === status && current.status === 'success' &&
      current.fetchStatus === 'idle' && !current.isInvalidated
    );
  }, [client, demo, read, scope, status, statusKey]);
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!read || !client) return () => {};
      const statusHash = hashKey(statusKey);
      const unsubscribeCache = client.getQueryCache().subscribe(({ query }) => {
        if (query.queryHash === statusHash) notify();
      });
      const unsubscribeSession = demo ? undefined : subscribeScanSession(notify);
      return () => {
        unsubscribeCache();
        unsubscribeSession?.();
      };
    },
    [client, demo, read, statusKey],
  );
  // The parent can retain its last report for reading after a status refresh fails.
  // Observe that exact status query without starting a second status read.
  const current = useSyncExternalStore(subscribe, getCurrent, () => false);
  if (!read || !current) return null;
  return {
    status,
    read: (id, signal) => read.call(transport, id, signal),
    isCurrent: getCurrent,
    queryKey: [...scope, 'report-dependencies', status.scanId, identity, reportInstance],
  };
}

export function ScanReportSections(props: Props) {
  const { status, demo, scope, filter } = props;
  const checks = status.checks ?? (status.check ? [status.check] : []);
  const identity = JSON.stringify([
    demo,
    scope,
    status.scanId,
    status.state,
    status.digest,
    status.platform,
    status.imageReference,
    status.updatedAt,
    status.checks,
    status.perCheck,
  ]);
  const dependencySource = useDependencySource(props, identity);
  const secretsFirst =
    status.perCheck?.secret?.outcome === 'checked' && (status.perCheck.secret.findingCount ?? 0) > 0;
  const secrets =
    demo || checks.includes('secret') ? (
      <div key="secrets" hidden={!demo && filter === 'cve'}>
        <SecretReport {...props} reportKey={`${identity}:secret`} />
      </div>
    ) : null;
  return (
    <div key={identity} className="scan-report-sections scan-journey-sections">
      {secretsFirst ? secrets : null}
      {checks.includes('vuln') ? (
        <div key="vulnerabilities" hidden={filter === 'secret'}>
          <VulnReport
            {...props}
            reportKey={`${identity}:vuln`}
            dependencySource={filter === 'secret' ? null : dependencySource}
          />
        </div>
      ) : null}
      {!secretsFirst ? secrets : null}
      {checks.includes('sbom') ? (
        <SbomReport {...props} reportKey={`${identity}:sbom`} dependencySource={dependencySource} />
      ) : null}
      {checks.length > 0 && filter === 'cve' && !checks.includes('vuln') ? (
        <p>Проверка уязвимостей не запрашивалась для этого образа.</p>
      ) : null}
      {checks.length > 0 && filter === 'secret' && !demo && !checks.includes('secret') ? (
        <p>Поиск возможных секретов не запрашивался для этого образа.</p>
      ) : null}
      {!demo && checks.length === 0 ? (
        <p>Сервер не подтвердил виды проверок. Результаты пока недоступны.</p>
      ) : null}
    </div>
  );
}

type SectionProps = Props & { reportKey: string; dependencySource?: ScanDependencyPathSource | null };
function useReportSelection<Q>(initial: Q) {
  const [selection, setSelection] = useState({ query: initial, revision: 0 });
  const select = (query: Q) => setSelection((previous) => ({ query, revision: previous.revision + 1 }));
  return [selection.query, select, selection.revision] as const;
}
function usePendingReportLoad<T>(
  identity: string,
  load: (cursor: string | undefined, signal: AbortSignal) => Promise<T>,
) {
  const [pending, setPending] = useState<{ identity: string; token: symbol } | null>(null);
  const read = useCallback(
    async (cursor: string | undefined, signal: AbortSignal) => {
      signal.throwIfAborted();
      const token = Symbol();
      const release = () => setPending((current) => (current?.token === token ? null : current));
      setPending({ identity, token });
      signal.addEventListener('abort', release, { once: true });
      try {
        return await load(cursor, signal);
      } finally {
        signal.removeEventListener('abort', release);
        // An obsolete read must never unlock the replacement query's controls.
        release();
      }
    },
    [identity, load],
  );
  return [read, pending?.identity === identity] as const;
}
function viewRowFingerprint(rows: Parameters<typeof fingerprintReportRows>[0], reportView: boolean): string {
  try {
    return fingerprintReportRows(rows);
  } catch (error) {
    if (reportView) throw new ReportViewContractError();
    throw error;
  }
}
function VulnReport({ status, transport, reportKey, demo, scope, filter, dependencySource }: SectionProps) {
  const label = 'Уязвимости';
  const [query, setQuery, revision] = useReportSelection<VulnReportQuery>({
    view: 'report-v1',
    limit: 7,
    sort: 'severity:desc',
    severity: null,
  });
  const supported = !demo && transport.kind === 'live';
  const enabled = isTerminalScanState(status.state) && !!status.perCheck?.vuln;
  const canFilter = enabled && status.perCheck?.vuln?.outcome === 'checked';
  const [flatDenied, setFlatDenied] = useState(false);
  const load = useCallback(
    async (cursor: string | undefined, signal: AbortSignal) => {
      try {
        const page = await transport.vuln(status.scanId, cursor, signal, supported ? query : undefined);
        if (!signal.aborted) setFlatDenied(false);
        return page;
      } catch (error) {
        if (!signal.aborted && vulnerabilityReportAccessLost(error)) setFlatDenied(true);
        throw error;
      }
    },
    [transport, status.scanId, supported, query],
  );
  const [loadPage, pending] = usePendingReportLoad(`${reportKey}:${revision}:${JSON.stringify(query)}`, load);
  const describe = useCallback(
    (page: ScanVuln): PageDescription => {
      if (supported && !page.page) throw new ReportViewContractError();
      const result = status.perCheck?.vuln;
      if (hasCveMetadata(page) || hasCveMetadata(result)) {
        if (
          !('resultContractVersion' in page) ||
          !result ||
          result.resultContractVersion !== 2 ||
          page.outcome !== result.outcome ||
          cveMetadataIdentity(page) !== cveMetadataIdentity(result) ||
          (page.outcome === 'unsupported' && page.reason !== result.reason)
        )
          throw new ReportIdentityError();
      }
      if (page.outcome !== 'checked')
        return {
          checked: false,
          identity: page.outcome,
          rowIds: [],
          rowFingerprint: fingerprintReportRows([]),
          total: null,
          nextCursor: null,
        };
      if (!matchesTarget(status, page)) throw new ReportIdentityError();
      checkVersion(status, 'vuln', page, page.findingCount);
      if (
        page.profile !== status.profile ||
        JSON.stringify(page.identifierCounts) !== JSON.stringify(status.identifierCounts)
      )
        throw new ReportIdentityError();
      return {
        checked: true,
        identity: JSON.stringify([
          page.image,
          page.platform,
          page.checkedAt,
          page.scannerVersion,
          page.identifierCounts,
          page.os,
          page.node,
          page.db,
          'resultContractVersion' in page ? cveMetadataIdentity(page) : null,
          reportViewIdentity(page.page),
        ]),
        rowIds: page.findings.map((item) => item.findingId),
        rowFingerprint: viewRowFingerprint(page.findings, !!page.page),
        total: page.page?.matchedCount ?? page.findingCount,
        ...(page.page ? { wholeTotal: page.page.totalCount, offset: page.page.offset } : {}),
        nextCursor: page.nextCursor,
      };
    },
    [status, supported],
  );
  const flatReport = (
    <>
      {/* Controls survive query changes; the keyed pager alone cancels and resets replaced reads. */}
      {!supported ? (
        <UnsupportedReportControls />
      ) : canFilter ? (
        <VulnReportControls query={query} onChange={setQuery} disabled={pending} label={label} />
      ) : null}
      <CursorReportPager
        reportKey={`${reportKey}:${revision}:${JSON.stringify(query)}`}
        queryKey={[
          ...scope,
          'report-page',
          status.scanId,
          'vuln',
          supported ? { view: query.view, ...normalizeReportQuery('vuln', query) } : null,
          reportKey,
        ]}
        label={label}
        numberedPageSize={7}
        load={loadPage}
        describe={describe}
        enabled={enabled}
        waiting={
          status.state === 'cancelled'
            ? `${label}: завершённый результат не сохранён. Число уязвимостей неизвестно.`
            : 'Результат проверки уязвимостей не подтверждён; число находок неизвестно.'
        }
      >
        {(page) =>
          page.outcome === 'failed' ? (
            <div className="scan-report-unavailable">
              <strong>Не удалось проверить уязвимости</strong>
              <p>Число уязвимостей неизвестно, а не равно нулю.</p>
              <ScanCheckFailure detail={page.failureDetail} reason={page.reason ?? page.errorCode} />
            </div>
          ) : page.outcome === 'unsupported' ? (
            <div className="scan-report-unavailable">
              <strong>Проверка уязвимостей не поддерживается</strong>
              <p>{scanReasonLabel(page.reason)}. Число уязвимостей неизвестно, а не равно нулю.</p>
              <p>Для этой области нужен другой способ проверки.</p>
              <CveDbFacts page={page} />
            </div>
          ) : (
            <>
              <div className="report-v2__result-context">
                <p className="report-v2__whole-count">
                  {page.findingCount === 0 ? (
                    '0 находок в выполненной проверенной области.'
                  ) : (
                    <>Всего находок в проверенной области: <strong>{page.findingCount}</strong>.</>
                  )}
                </p>

                <div className="scan-report-section__coverage">
                  {page.os ? (
                    <p>
                      Системные пакеты:{' '}
                      {page.os.outcome === 'checked' ? 'проверены' : outcomes[page.os.outcome]}
                      {page.os.outcome === 'unsupported' ? ` · ${scanReasonLabel(page.os.reason)}` : ''}
                    </p>
                  ) : null}
                  {page.node ? (
                    <p>
                      Пакеты приложения (Node/npm):{' '}
                      {page.node.outcome === 'checked' ? 'проверены' : outcomes[page.node.outcome]}
                      {page.node.outcome === 'unsupported' ? ` · ${scanReasonLabel(page.node.reason)}` : ''}
                      {page.node.outcome === 'unsupported' && page.node.reason === 'NODE_INVENTORY_UNKNOWN'
                        ? ' · Инвентарь не установлен; отсутствие Node-пакетов не доказано.'
                        : ''}
                    </p>
                  ) : null}
                  {!page.os && <p>Системные пакеты: покрытие неизвестно.</p>}
                  {!page.node && <p>Пакеты приложения (Node/npm): покрытие неизвестно.</p>}
                </div>
                <CveDbFacts page={page} />
                <details className="scan-report-section__metadata">
                  <summary>Подробности · данные проверки уязвимостей</summary>
                  {page.identifierCounts ? (
                    <p>
                      Весь сохранённый отчёт (до фильтров): {identifierCountLabel(page.identifierCounts)}. На
                      этой странице: {identifierCountLabel(countVulnerabilityIdentifiers(page.findings))}.
                    </p>
                  ) : null}
                  <p>
                    scanner {page.scannerVersion} · проверено {page.checkedAt}
                    {status.perCheck?.vuln?.checksVersion
                      ? ` · checks ${status.perCheck.vuln.checksVersion}`
                      : ''}
                  </p>
                </details>
              </div>

              {page.page?.matchedCount === 0 && page.findingCount > 0 ? (
                <p>По выбранному фильтру находок нет. Измените фильтр, чтобы увидеть остальные.</p>
              ) : null}
              <ul className="scan-vuln-list" aria-label={`Находки ${label}`}>
                {page.findings.map((finding) => (
                  <VulnAdvisoryCard
                    key={finding.findingId}
                    finding={finding}
                    comparisonOrigin={{ scanId: status.scanId, demo }}
                    dependencySource={dependencySource}
                  />
                ))}
              </ul>
            </>
          )
        }
      </CursorReportPager>
    </>
  );
  return (
    <section
      id={reportSourceTargets.vuln}
      tabIndex={-1}
      aria-label={`Результаты ${label}`}
      className="scan-report-section"
    >
      <h3 id={reportSourceFocusId('vuln')} tabIndex={-1}>
        {label}
      </h3>
      <p className="scan-report-section__intro">Оценка опасности относится к находке, не ко всему образу.</p>
      <VulnerabilityReportModes
        status={status}
        transport={transport}
        scope={scope}
        demo={demo}
        visible={filter !== 'secret'}
        flatDenied={flatDenied}
        flatPending={pending}
      >
        {flatReport}
      </VulnerabilityReportModes>
    </section>
  );
}

function isV2CvePage(page: ScanVuln): page is Extract<ScanVuln, { resultContractVersion: 2 }> {
  return 'resultContractVersion' in page && page.resultContractVersion === 2;
}

function CveDbFacts({ page }: { page: Exclude<ScanVuln, { outcome: 'failed' }> }) {
  const v2 = isV2CvePage(page) ? page : null;
  return (
    <div className="scan-report-db">
      {v2 ? (
        <div className="scan-report-db__policy">
          <p>Возраст базы на момент проверки: {savedDbAge(v2.db, v2.dbPolicy.evaluatedAt)}.</p>
          {v2.dbPolicy.warnings.includes('DB_DATA_OLDER_THAN_24H') ? (
            <p className="scan-vuln-row__warning">Данные базы старше 24 часов на момент проверки.</p>
          ) : null}
          {v2.dbPolicy.warnings.includes('DB_PUBLICATION_OVERDUE') ? (
            <p className="scan-vuln-row__warning">Ожидаемое обновление базы не вышло к моменту проверки.</p>
          ) : null}
        </div>
      ) : (
        <p className="scan-a1__muted">Актуальность базы на момент проверки не подтверждена.</p>
      )}
      <details className="scan-report-section__metadata">
        <summary>Сведения о базе уязвимостей</summary>
        {v2 ? (
          <>
            <p>
              <strong>Политика CVE DB: UpdatedAt + 14 дней включительно</strong> ·{' '}
              {v2.dbPolicy.status === 'stale-but-usable' ? 'допустима с предупреждениями' : 'допустима'} на
              сохранённый момент проверки, не сейчас.
            </p>
            <p>
              Оценено {new Date(v2.dbPolicy.evaluatedAt).toISOString()}. Текущая готовность базы не подтверждена.
            </p>
          </>
        ) : null}
        {page.db ? (
          <>
            <p>
              DB {page.db.manifestDigest} · {page.db.signer} (локальная аттестация, не подпись издателя;
              браузер не проверяет подпись).
            </p>
            <p>UpdatedAt · обновлена {page.db.updatedAt}</p>
            <p>DownloadedAt · загружена {page.db.downloadedAt}</p>
            <p>NextUpdate · ожидаемая публикация {page.db.nextUpdate}, не срок допустимости.</p>
          </>
        ) : (
          <p>Идентичность DB не предоставлена.</p>
        )}
        {v2 ? (
          <>
            <p>usableUntil · предел политики {v2.usableUntil} (включительно).</p>
            <p>
              worker checkedAt · {v2.checkedAt} · сохранённый clock {v2.workerCheckedAt}
            </p>
            <p>result contract 2 · envelope 1 · {v2.dbPolicy.policy}</p>
          </>
        ) : null}
      </details>
    </div>
  );
}

function SbomCurrentPage({ components, onPage }: {
  components: ScanSbom['components'];
  onPage: (components: ScanSbom['components'] | null) => void;
}) {
  // Publish only the page accepted and rendered by the pager, not the last transport response.
  useLayoutEffect(() => {
    onPage(components);
    return () => onPage(null);
  }, [components, onPage]);
  return null;
}

function SbomReport({ status, transport, reportKey, demo, scope, dependencySource }: SectionProps) {
  const [open, setOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState<ScanSbom['components'] | null>(null);
  const [query, setQuery, revision] = useReportSelection<SbomReportQuery>({
    view: 'report-v1',
    limit: 25,
    sort: 'name:asc',
    ecosystem: null,
    name: null,
  });
  const supported = !demo && transport.kind === 'live';
  const enabled = isTerminalScanState(status.state) && !!status.perCheck?.sbom;
  const canFilter = enabled && status.perCheck?.sbom?.outcome === 'checked';
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      transport.sbom(status.scanId, cursor, signal, supported ? query : undefined),
    [transport, status.scanId, supported, query],
  );
  const [loadPage, pending] = usePendingReportLoad(`${reportKey}:${revision}:${JSON.stringify(query)}`, load);
  const describe = useCallback(
    (page: ScanSbom): PageDescription => {
      if (supported && !page.page) throw new ReportViewContractError();
      if (page.outcome !== 'checked')
        return {
          checked: false,
          identity: page.outcome,
          rowIds: [],
          rowFingerprint: fingerprintReportRows([]),
          total: null,
          nextCursor: null,
        };
      if (!matchesTarget(status, page)) throw new ReportIdentityError();
      checkVersion(status, 'sbom', page, page.componentCount);
      return {
        checked: true,
        identity: JSON.stringify([
          page.image,
          page.platform,
          page.checkedAt,
          page.scannerVersion,
          page.os,
          reportViewIdentity(page.page),
        ]),
        rowIds: page.components.map((item) => JSON.stringify([item.ecosystem, item.name, item.version])),
        rowFingerprint: viewRowFingerprint(page.components, !!page.page),
        total: page.page?.matchedCount ?? page.componentCount,
        ...(page.page ? { wholeTotal: page.page.totalCount, offset: page.page.offset } : {}),
        nextCursor: page.nextCursor,
      };
    },
    [status, supported],
  );
  return (
    <details
      aria-label="Пакеты SBOM"
      className="scan-report-section report-v2__sbom"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        Состав образа · найти пакет и его версию
        {status.perCheck?.sbom?.outcome === 'checked' && status.perCheck.sbom.componentCount != null ? (
          <>
            {' '}
            · <ReportCount value={status.perCheck.sbom.componentCount} unit="package" />
          </>
        ) : null}
      </summary>
      <p className="scan-report-section__intro">Инвентарь пакетов (SBOM), без оценки уязвимостей.</p>
      {!supported ? (
        <UnsupportedReportControls />
      ) : canFilter ? (
        <SbomReportControls query={query} onChange={setQuery} disabled={pending} currentPage={currentPage} />
      ) : null}
      <CursorReportPager
        reportKey={`${reportKey}:${revision}:${JSON.stringify(query)}`}
        queryKey={[
          ...scope,
          'report-page',
          status.scanId,
          'sbom',
          supported ? { view: query.view, ...normalizeReportQuery('sbom', query) } : null,
          reportKey,
        ]}
        label="Пакеты"
        load={loadPage}
        describe={describe}
        enabled={enabled}
        waiting={
          status.state === 'cancelled'
            ? 'Состав пакетов не сохранён до отмены. Число пакетов неизвестно.'
            : 'Состав образа ещё не подтверждён; число пакетов неизвестно.'
        }
      >
        {(page) =>
          page.outcome === 'failed' ? (
            <>
              <p>Состав образа не проверен. Число пакетов неизвестно.</p>
              <ScanCheckFailure detail={page.failureDetail} reason={page.reason ?? page.errorCode} />
            </>
          ) : (
            <>
              {supported ? <SbomCurrentPage components={page.components} onPage={setCurrentPage} /> : null}
              {open && supported && transport.capabilities.list && scope[0] === 'live-scans' ? (
                <SbomExportButton status={status} scope={scope} transport={transport} page={page} />
              ) : null}
              <p>
                <ReportCount value={page.componentCount} unit="package" /> · ОС {page.os.name}{' '}
                {page.os.version} · {page.platform}
              </p>
              <details className="scan-report-section__metadata">
                <summary>Сведения о составе пакетов</summary>
                <p>Образ: {page.image}</p>
                <p>
                  scanner {page.scannerVersion} · проверено {page.checkedAt}
                </p>
              </details>
              {page.page?.matchedCount === 0 ? (
                <p>Пакетов с такими параметрами нет. Измените фильтр.</p>
              ) : null}
              <ul className="scan-report-inventory">
                {page.components.map((component) => (
                  <li key={JSON.stringify(component)}>
                    <strong>{component.name}</strong>
                    <span>
                      {component.ecosystem} · версия {component.version}
                    </span>
                    {open && dependencySource ? (
                      <ScanDependencyPath source={dependencySource} target={component} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </CursorReportPager>
    </details>
  );
}

function SecretReport({ status, transport, reportKey, demo, scope, filter, onResetFilter }: SectionProps) {
  const [query, setQuery, revision] = useReportSelection<SecretReportQuery>({
    view: 'report-v1',
    limit: 25,
    sort: 'ruleId:asc',
    ruleId: null,
    linePresence: null,
  });
  const supported = !demo && transport.kind === 'live';
  const canFilter = isTerminalScanState(status.state) && status.perCheck?.secret?.outcome === 'checked';
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      transport.results(status.scanId, cursor, signal, supported ? query : undefined),
    [transport, status.scanId, supported, query],
  );
  const [loadPage, pending] = usePendingReportLoad(`${reportKey}:${revision}:${JSON.stringify(query)}`, load);
  const describe = useCallback(
    (page: ScanResults): PageDescription => {
      if (supported && !page.page) throw new ReportViewContractError();
      const coverage = page.coverage.find((item) => item.check === 'Secrets');
      const result = status.perCheck?.secret;
      if (
        !demo &&
        (coverage?.status !== result?.outcome ||
          (coverage?.checkedAt !== undefined &&
            result?.checkedAt !== undefined &&
            coverage.checkedAt !== result.checkedAt) ||
          (result?.outcome === 'checked' &&
            ((result.findingCount != null && result.findingCount !== coverage?.findingCount) ||
              (result.scannerVersion != null && result.scannerVersion !== coverage?.scannerVersion))))
      )
        throw new ReportIdentityError();
      if (!demo && coverage?.status === 'checked' && !isTerminalScanState(status.state))
        throw new ReportIdentityError();
      return {
        checked: coverage?.status === 'checked',
        identity: JSON.stringify([coverage, reportViewIdentity(page.page)]),
        rowIds: coverage?.status === 'checked' ? page.findings.map((item) => item.findingId) : [],
        rowFingerprint: viewRowFingerprint(coverage?.status === 'checked' ? page.findings : [], !!page.page),
        total:
          coverage?.status === 'checked' ? (page.page?.matchedCount ?? coverage.findingCount ?? null) : null,
        ...(page.page ? { wholeTotal: page.page.totalCount, offset: page.page.offset } : {}),
        nextCursor: coverage?.status === 'checked' ? page.nextCursor : null,
      };
    },
    [status, demo, supported],
  );
  return (
    <section
      id={reportSourceTargets.secret}
      tabIndex={-1}
      aria-label="Возможные секреты"
      className="scan-report-section"
    >
      <h3 id={reportSourceFocusId('secret')} tabIndex={-1}>
        Возможные ключи и пароли
      </h3>
      <p className="scan-report-section__intro">Совпадение не доказывает утечку. Значения не отображаются.</p>
      {!supported ? (
        <UnsupportedReportControls />
      ) : canFilter ? (
        <SecretReportControls query={query} onChange={setQuery} disabled={pending} />
      ) : null}
      <CursorReportPager
        reportKey={`${reportKey}:${revision}:${JSON.stringify(query)}`}
        queryKey={[
          ...scope,
          'report-page',
          status.scanId,
          'secret',
          supported ? { view: query.view, ...normalizeReportQuery('secret', query) } : null,
          reportKey,
        ]}
        label="Возможные секреты"
        load={loadPage}
        describe={describe}
        enabled={demo || !!status.perCheck?.secret}
        waiting={
          status.state === 'cancelled'
            ? 'Результат поиска секретов не сохранён до отмены. Число находок неизвестно.'
            : 'Результат поиска секретов не подтверждён; число находок неизвестно.'
        }
      >
        {(page) => {
          const coverage = page.coverage.find((item) => item.check === 'Secrets');
          const findings =
            coverage?.status === 'checked'
              ? page.findings.filter((item) => !demo || filter === 'all' || item.category === filter)
              : [];
          return (
            <>
              {coverage ? (
                <p>
                  Поиск секретов: {outcomes[coverage.status]}
                  {coverage.status !== 'failed' && coverage.reason
                    ? ` · ${scanReasonLabel(coverage.reason) === coverage.reason ? 'причина не описана' : scanReasonLabel(coverage.reason)}`
                    : ''}
                </p>
              ) : (
                <p>Неизвестно, выполнен ли поиск секретов.</p>
              )}
              {coverage?.status === 'failed' ? (
                <ScanCheckFailure detail={coverage.failureDetail} reason={coverage.reason} />
              ) : coverage?.reason ? (
                <details className="scan-report-section__metadata">
                  <summary>Код причины</summary>
                  <p>{coverage.reason}</p>
                </details>
              ) : null}
              {findings.some((finding) => finding.category === 'secret') ? (
                <p className="report-v2__secret-guidance">
                  Проверьте совпадения в своей системе, не раскрывая значения. Действующие ключи отзовите,
                  пароли смените; затем удалите секреты из сборки и пересоберите образ.
                </p>
              ) : null}
              {findings.length ? (
                <ul className="scan-report-inventory report-v2__secret-findings">
                  {findings.map((finding, index) => (
                    <li key={finding.findingId}>
                      <strong>
                        {finding.category === 'secret' ? 'Возможный секрет' : 'Демонстрационная находка'} · №{' '}
                        {index + 1} на этой странице
                      </strong>
                      <div className="report-v2__secret-location">
                        <span>
                          {finding.line == null ? 'Номер строки неизвестен' : `Строка ${finding.line}`}
                        </span>
                        <span>
                          Тип совпадения: <code>{finding.ruleId}</code>
                        </span>
                      </div>
                      {finding.location ? (
                        <p className="report-v2__secret-path">Место: {finding.location}</p>
                      ) : null}
                      <details>
                        <summary>Подробности · правило и место находки</summary>
                        <p>
                          Правило: {finding.ruleId} · категория: {finding.category}
                        </p>
                        {finding.evidenceRef ? <p>Ссылка на свидетельство: {finding.evidenceRef}</p> : null}
                        <p>ID: {finding.findingId}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              ) : coverage?.status === 'checked' &&
                page.page?.matchedCount === 0 &&
                coverage.findingCount !== 0 ? (
                <p>По выбранному фильтру находок нет.</p>
              ) : demo && filter !== 'all' ? (
                <p>
                  Нет совпадений фильтра на загруженной странице.{' '}
                  <button type="button" className="scan-a1__link" onClick={onResetFilter}>
                    Сбросить фильтр
                  </button>
                </p>
              ) : coverage?.status === 'checked' && coverage.findingCount === 0 ? (
                <p>В выполненной проверке секретов находок нет.</p>
              ) : coverage?.status === 'checked' ? (
                <p>На текущей странице находок нет; это не значит, что их нет во всём отчёте.</p>
              ) : (
                <p>Нет подтверждённых находок: область не проверена полностью.</p>
              )}
            </>
          );
        }}
      </CursorReportPager>
    </section>
  );
}
