import { useCallback } from 'react';
import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { isTerminalScanState } from '@/features/scan-status/state';
import { SecretReportControls } from '../../controls';
import { coverageLabels } from '../../coverageLabels';
import { ScanCheckFailure } from '@/features/scans/ui/ScanCheckFailure/ScanCheckFailure';
import { CursorReportPager, ReportIdentityError, type PageDescription } from '../../pagination';
import { scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import { normalizeReportQuery, ReportViewContractError, reportViewIdentity } from '@/shared/api/scans/reportView';
import type { SecretReportQuery } from '@/shared/api/scans/reportView';
import type { ScanResults } from '@/shared/api/scans/scanTransport';

import { imageSecretHiddenPath, imageSecretRule, reviewSecret } from '../../model/findingAdvice';
import { usePendingReportLoad, useReportSelection, viewRowFingerprint, type SectionProps } from '../../model/reportSectionModel';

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
      {supported && canFilter ? (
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
            ? 'Результат поиска секретов не сохранён.'
            : 'Результат поиска секретов пока недоступен.'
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
              {coverage && coverage.status !== 'checked' && coverage.status !== 'failed' ? (
                <p>
                  {coverageLabels[coverage.status]}
                  {coverage.reason
                    ? ` · ${scanReasonLabel(coverage.reason) === coverage.reason ? 'причина не описана' : scanReasonLabel(coverage.reason)}`
                    : ''}
                </p>
              ) : null}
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
                  Сканер указал совпадение по правилу поиска; действительность секрета не проверялась.{' '}
                  {reviewSecret} Пересоберите образ без него.
                </p>
              ) : null}
              {findings.length ? (
                <ul className="scan-report-inventory report-v2__secret-findings">
                  {findings.map((finding, index) => {
                    const rule = imageSecretRule(finding.ruleId);
                    return (
                      <li key={finding.findingId}>
                        <strong>
                          {finding.category === 'secret' ? 'Возможный секрет' : 'Уязвимость'} · №{' '}
                          {index + 1} на этой странице
                        </strong>
                        <div className="report-v2__secret-location">
                          <span>
                            {finding.line == null ? 'Номер строки неизвестен' : `Строка ${finding.line}`}
                          </span>
                          <span>{rule.label}: <code>{rule.value}</code></span>
                        </div>
                        <p className="report-v2__secret-path">{imageSecretHiddenPath}</p>
                        <details>
                          <summary>Подробности · правило и место находки</summary>
                          <p>Правило: {rule.value} · категория: {finding.category}</p>
                          <p>ID: {finding.findingId}</p>
                        </details>
                      </li>
                    );
                  })}
                </ul>
              ) : coverage?.status === 'checked' && demo && filter !== 'all' ? (
                <p>
                  Нет совпадений фильтра на загруженной странице.{' '}
                  <button type="button" className="scan-a1__link" onClick={onResetFilter}>
                    Сбросить фильтр
                  </button>
                </p>
              ) : null}
            </>
          );
        }}
      </CursorReportPager>
    </section>
  );
}
