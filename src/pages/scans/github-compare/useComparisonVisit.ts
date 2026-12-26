import { useCallback, useMemo } from 'react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { createGitHubScanTransport, isGitHubScanId } from '@/shared/api/scans/githubScanTransport';
import { readGitHubReport } from '../githubReportNavigation';
import { isGitHubReportState } from './githubComparison';
import type { ComparisonVisit, ReportSide, Selection } from './reportSelection';

function readReportId(params: URLSearchParams, side: ReportSide) {
  const ids = params.getAll(side);

  if (ids.length === 0) {
    return '';
  }

  return ids.length === 1 && isGitHubScanId(ids[0]) ? ids[0] : null;
}

function readSelection(search: string): Selection {
  const params = new URLSearchParams(search);
  const baseline = readReportId(params, 'baseline');
  const candidate = readReportId(params, 'candidate');

  return {
    baseline: baseline ?? '',
    candidate: candidate ?? '',
    invalidLink: baseline === null || candidate === null,
  };
}

export function useComparisonVisit(scope: LiveContext['scope']) {
  const { key: locationKey, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const entryKey = typeof state?.githubCompareEntry === 'string' ? state.githubCompareEntry : locationKey;
  const client = useQueryClient();
  const [, generation, subject] = scope;
  const selectionKey = useMemo(() => [...scope, 'github', 'compare-selection'], [scope]);
  const visitKey = useMemo(() => [...selectionKey, entryKey, search], [selectionKey, entryKey, search]);
  const searchSelection = useMemo(() => readSelection(search), [search]);
  const navigatedReport = readGitHubReport(client, scope, state?.baselineScanId);
  const fromReport =
    navigatedReport?.scanId === searchSelection.baseline && isGitHubReportState(navigatedReport.state)
      ? navigatedReport
      : undefined;
  const hasLinkedSelection = Boolean(
    searchSelection.baseline || searchSelection.candidate || searchSelection.invalidLink,
  );
  // Keep the draft alive while the page is open, including long reviews of the results.
  useQuery({ queryKey: visitKey, queryFn: skipToken, notifyOnChangeProps: [] });
  useQuery({ queryKey: selectionKey, queryFn: skipToken, notifyOnChangeProps: [] });
  const visit = client.getQueryState<ComparisonVisit>(visitKey);
  const cached =
    visit?.data || hasLinkedSelection ? visit : client.getQueryState<ComparisonVisit>(selectionKey);
  const previousVisit = cached?.status === 'success' && !cached.isInvalidated ? cached.data : undefined;
  const transport = useMemo(
    () => createGitHubScanTransport({ generation, subject }, () => void requestBrowserSessionCheck(client)),
    [client, generation, subject],
  );
  const rememberVisit = useCallback(
    (visit: ComparisonVisit) => {
      if (!transport.isCurrent()) {
        return;
      }

      // Only the same history entry may restore a result. New visits can reuse the draft.
      client.setQueryData(visitKey, visit);
      client.setQueryData(selectionKey, { ...visit, confirmed: false });
    },
    [client, selectionKey, transport, visitKey],
  );
  function confirmSelection(selection: Selection) {
    if (!transport.isCurrent()) {
      return;
    }

    const params = new URLSearchParams(search);
    params.set('baseline', selection.baseline);
    params.set('candidate', selection.candidate);
    const next = `?${params}`;

    if (next !== search) {
      navigate(
        { search: next, hash },
        {
          replace: true,
          state: { githubCompareEntry: entryKey },
          preventScrollReset: true,
        },
      );
    }
  }

  return {
    entryKey,
    searchSelection,
    hasLinkedSelection,
    fromReport,
    previousVisit,
    transport,
    rememberVisit,
    confirmSelection,
  };
}
