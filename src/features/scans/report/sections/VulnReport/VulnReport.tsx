import { useCallback, useState } from 'react';
import { ScoreEvidence } from '@/features/security-score/scoreEvidence';
import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { vulnerabilityReportAccessLost } from '@/features/saved-report';
import { isTerminalScanState } from '@/features/scan-status/state';
import { VulnReportControls } from '../../controls';
import { CursorReportPager, ReportIdentityError, type PageDescription } from '../../pagination';
import { scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import { ScanCheckFailure } from '@/features/scans/ui/ScanCheckFailure/ScanCheckFailure';
import { cveMetadataIdentity, hasCveMetadata, savedDbAge } from '@/shared/api/scans/cveDbMetadata';
import {
  countVulnerabilityIdentifiers,
  identifierCountLabel,
} from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import {
  normalizeReportQuery,
  ReportViewContractError,
  reportViewIdentity,
  type VulnReportQuery,
} from '@/shared/api/scans/reportView';
import type { ScanVuln } from '@/shared/api/scans/scanTransport';
import { canonicalAnalystReviewTime } from '@/shared/api/scans/analystReview';
import { FindingAnalystReview } from '../../ui/FindingAnalystReview/FindingAnalystReview';
import { verifyImageFix } from '../../model/findingAdvice';
import { fingerprintReportRows } from '../../model/reportRowFingerprint';

import { VulnAdvisoryCard } from '../../ui/VulnAdvisoryCard/VulnAdvisoryCard';
import { VulnPageTriage } from '../../ui/VulnPageTriage/VulnPageTriage';
import { VulnerabilityCoverage } from '../../ui/VulnerabilityCoverage/VulnerabilityCoverage';
import { VulnerabilityReportModes } from '../../ui/VulnerabilityReportModes/VulnerabilityReportModes';
import {
  checkVersion,
  matchesTarget,
  usePendingReportLoad,
  useReportSelection,
  viewRowFingerprint,
  type SectionProps,
} from '../../model/reportSectionModel';

export function VulnReport({ status, transport, reportKey, demo, scope, filter, findingsVisible = true, dependencySource }: SectionProps) {
  const label = 'Уязвимости';
  const [query, setQuery, revision] = useReportSelection<VulnReportQuery>({
    view: 'report-v1',
    limit: 7,
    sort: 'severity:desc',
    severity: null,
  });
  const supported = !demo && transport.kind === 'live';
  const reviewTransport = supported && status.state === 'completed' && status.analystReviewAvailable
    ? transport.analystReview
    : undefined;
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
      {supported && canFilter ? (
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
            ? 'Результат проверки уязвимостей не сохранён.'
            : 'Результат проверки уязвимостей пока недоступен.'
        }
      >
        {(page) =>
          page.outcome === 'failed' ? (
            <ScanCheckFailure detail={page.failureDetail} reason={page.reason ?? page.errorCode} />
          ) : page.outcome === 'unsupported' ? (
            <div className="scan-report-unavailable">
              <p>{scanReasonLabel(page.reason)}.</p>
              <CveDbFacts page={page} />
            </div>
          ) : (
            <>
              {page.nextCursor === null && (!page.page || page.page.offset === 0) ? (
                <ScoreEvidence status={status} rows={page.findings} />
              ) : null}
              <div className="report-v2__result-context">
                <VulnerabilityCoverage os={page.os} node={page.node} />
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

              {page.findings.length > 0 ? <p className="scan-report-section__intro">{verifyImageFix}</p> : null}
              <VulnPageTriage findings={page.findings} />
              <ul className="scan-vuln-list" aria-label={`Находки ${label}`}>
                {page.findings.map((finding) => {
                  const snapshotKey = page.analystReviewKeys?.[finding.findingId];
                  const checkedAt = snapshotKey ? canonicalAnalystReviewTime(page.checkedAt) : undefined;
                  return (
                    <VulnAdvisoryCard
                      key={finding.findingId}
                      finding={finding}
                      comparisonOrigin={{ scanId: status.scanId, demo }}
                      dependencySource={dependencySource}
                      analystReview={
                        reviewTransport && status.digest && snapshotKey && checkedAt ? (
                          <FindingAnalystReview
                            key={JSON.stringify([scope, reportKey])}
                            scanId={status.scanId}
                            findingId={finding.findingId}
                            digest={status.digest}
                            platform={page.platform}
                            checkedAt={checkedAt}
                            snapshotKey={snapshotKey}
                            transport={reviewTransport}
                          />
                        ) : null
                      }
                    />
                  );
                })}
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
      <VulnerabilityReportModes
        status={status}
        transport={transport}
        scope={scope}
        demo={demo}
        visible={filter !== 'secret'}
        findingsVisible={findingsVisible}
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
      <details className="scan-report-section__metadata">
        <summary>Сведения о базе уязвимостей</summary>
        {v2 ? (
          <>
            <p>Возраст базы на момент проверки: {savedDbAge(v2.db, v2.dbPolicy.evaluatedAt)}.</p>
            {v2.dbPolicy.warnings.includes('DB_DATA_OLDER_THAN_24H') ? (
              <p>Данные базы старше 24 часов на момент проверки.</p>
            ) : null}
            {v2.dbPolicy.warnings.includes('DB_PUBLICATION_OVERDUE') ? (
              <p>Ожидаемое обновление базы не вышло к моменту проверки.</p>
            ) : null}
            <p>
              <strong>Политика CVE DB: UpdatedAt + 14 дней включительно</strong> ·{' '}
              {v2.dbPolicy.status === 'stale-but-usable' ? 'допустима с предупреждениями' : 'допустима'} на
              сохранённый момент проверки, не сейчас.
            </p>
            <p>
              Оценено {new Date(v2.dbPolicy.evaluatedAt).toISOString()}. Текущая готовность базы не подтверждена.
            </p>
          </>
        ) : <p>Актуальность базы на момент проверки не подтверждена.</p>}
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
