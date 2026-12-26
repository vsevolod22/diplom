import { useCallback, useContext, useLayoutEffect, useState } from 'react';
import { vulnerabilityReportAccessLost } from '@/features/saved-report';
import { isTerminalScanState } from '@/features/scan-status/state';
import { normalizeReportQuery, type VulnReportQuery } from '@/shared/api/scans/reportView';
import type { ScanVuln } from '@/shared/api/scans/scanTransport';
import { FindingsVisit } from '../../../model/findingsVisit';
import {
  usePendingReportLoad,
  useReportSelection,
  type SectionProps,
} from '../../../model/reportSectionModel';
import { describeVulnPage } from './describeVulnPage';

const PAGE_SIZE = 7;

function useVulnSelection({ filter, status }: Pick<SectionProps, 'filter' | 'status'>) {
  const visit = useContext(FindingsVisit);
  const [query, setQuery, revision] = useReportSelection<VulnReportQuery>(
    visit?.initial?.query ?? {
      view: 'report-v1',
      limit: PAGE_SIZE,
      sort: 'severity:desc',
      severity: null,
    },
  );
  const remember = visit?.remember;
  useLayoutEffect(() => {
    remember?.({ category: filter, query });
  }, [remember, filter, query]);
  const [returnId] = useState(() => {
    const finding = visit?.initial?.finding;

    return finding && finding.updatedAt === status.updatedAt ? finding.id : null;
  });
  const [flatReady, setFlatReady] = useState(false);
  const confirmList = useCallback((list: HTMLUListElement | null) => {
    if (list) {
      setFlatReady(true);
    }
  }, []);

  return {
    query,
    setQuery,
    revision,
    listRef: returnId ? confirmList : undefined,
    returnId: flatReady && !revision ? returnId : null,
  };
}

export function useVulnReport(props: SectionProps) {
  const { demo, transport, status, reportKey, scope } = props;
  const { query, setQuery, revision, listRef, returnId } = useVulnSelection(props);
  const supported = !demo && transport.kind === 'live';
  const reviewTransport =
    supported && status.state === 'completed' && status.analystReviewAvailable
      ? transport.analystReview
      : undefined;
  const review =
    reviewTransport && status.digest
      ? { key: JSON.stringify([scope, reportKey]), transport: reviewTransport, digest: status.digest }
      : undefined;
  const enabled = isTerminalScanState(status.state) && !!status.perCheck?.vuln;
  const canFilter = enabled && status.perCheck?.vuln?.outcome === 'checked';
  const [flatDenied, setFlatDenied] = useState(false);
  const load = useCallback(
    async (cursor: string | undefined, signal: AbortSignal) => {
      try {
        const page = await transport.vuln(status.scanId, cursor, signal, supported ? query : undefined);

        if (!signal.aborted) {
          setFlatDenied(false);
        }

        return page;
      } catch (error) {
        if (!signal.aborted && vulnerabilityReportAccessLost(error)) {
          setFlatDenied(true);
        }

        throw error;
      }
    },
    [transport, status.scanId, supported, query],
  );
  const pagerKey = `${reportKey}:${revision}:${JSON.stringify(query)}`;
  const [loadPage, pending] = usePendingReportLoad(pagerKey, load);

  const describe = useCallback(
    (page: ScanVuln) => describeVulnPage(page, status, supported),
    [status, supported],
  );

  return {
    query,
    setQuery,
    pending,
    flatDenied,
    returnId,
    list: { listRef, review, demo, dependencySource: props.dependencySource },
    showControls: supported && canFilter,
    pager: {
      reportKey: pagerKey,
      queryKey: [
        ...scope,
        'report-page',
        status.scanId,
        'vuln',
        supported ? { view: query.view, ...normalizeReportQuery('vuln', query) } : null,
        reportKey,
      ],
      numberedPageSize: PAGE_SIZE,
      load: loadPage,
      describe,
      enabled,
      waiting:
        status.state === 'cancelled'
          ? 'Результат проверки уязвимостей не сохранён.'
          : 'Результат проверки уязвимостей пока недоступен.',
    },
  };
}
