import { useCallback } from 'react';
import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { isTerminalScanState } from '@/features/scan-status/state';
import { SecretReportControls, UnsupportedReportControls } from '@/features/scans/report/controls';
import { coverageLabels } from '@/features/scans/report/coverageLabels';
import { ScanCheckFailure } from '@/features/scans/ScanCheckFailure';
import { CursorReportPager, ReportIdentityError, type PageDescription } from '@/features/scans/report/pagination';
import { scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import { normalizeReportQuery, ReportViewContractError, reportViewIdentity } from '@/shared/api/scans/reportView';
import type { SecretReportQuery } from '@/shared/api/scans/reportView';
import type { ScanResults } from '@/shared/api/scans/scanTransport';

import { usePendingReportLoad, useReportSelection, viewRowFingerprint, type SectionProps } from './reportSectionModel';

export function SecretReport({ status, transport, reportKey, demo, scope, filter, onResetFilter }: SectionProps) {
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
                  Поиск секретов: {coverageLabels[coverage.status]}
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
