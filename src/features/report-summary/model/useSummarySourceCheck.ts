import { useLayoutEffect, useRef, useState } from 'react';
import type { QueryState } from '@tanstack/react-query';
import {
  contextFence,
  matchesSummaryTuple,
  type SummaryClient,
  type SummaryContext,
  type SummarySource,
} from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus, ScanTransport, VulnFinding } from '@/shared/api/scans/scanTransport';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import {
  loadSavedVulnerabilityReport,
  pinnedTarget,
  useVulnerabilityReportConfirmation,
} from '@/features/saved-report';
import { sameSummaryFinding, type SavedSummaryEvidence } from './summarySourceEvidence';

type ReadClient = Pick<SummaryClient, 'context' | 'current'>;

const noScope: readonly string[] = [];
type Result = { kind: 'loading' | 'unavailable' } | { kind: 'ready'; row: VulnFinding };
type Selection = {
  paragraph: number;
  findingId: string;
  proof: QueryState<ScanStatus>;
  transport: ScanTransport;
  context: SummaryContext;
  saved: SavedSummaryEvidence;
  client: ReadClient;
  result: Result;
};

export function useSummarySourceCheck(
  status: ScanStatus,
  transport: ScanTransport,
  client: ReadClient,
  context: SummaryContext | null,
  saved: SavedSummaryEvidence | null,
) {
  const live = useLiveScanSession();
  const { confirmation, read, subscribe } = useVulnerabilityReportConfirmation({
    status,
    scope: live?.scope ?? noScope,
    demo: false,
  });
  const [selection, setSelection] = useState<Selection | null>(null);
  const request = useRef<AbortController | null>(null);
  const hasLiveTransport = live?.transport === transport && transport.kind === 'live';
  useLayoutEffect(
    () => () => request.current?.abort(),
    [confirmation, context, saved, transport, client, hasLiveTransport],
  );

  const coverage = status.perCheck?.vuln;
  const available = !!(
    hasLiveTransport &&
    confirmation &&
    confirmation !== 'denied' &&
    client.current() &&
    saved &&
    context &&
    matchesSummaryTuple(saved.reply, context) &&
    context.scanId === status.scanId &&
    context.digest === status.digest &&
    context.platform === status.platform &&
    status.state === 'completed' &&
    pinnedTarget(status) &&
    coverage?.outcome === 'checked' &&
    coverage.checkedAt &&
    coverage.scannerVersion
  );
  const active =
    available &&
    selection?.proof === confirmation &&
    selection.context === context &&
    selection.saved === saved &&
    selection.transport === transport &&
    selection.client === client
      ? selection
      : null;

  function close() {
    request.current?.abort();
    setSelection(null);
  }

  async function check(paragraph: number, source: SummarySource) {
    const proof = read();
    const cited = saved?.citedCves.get(source.findingId);

    if (
      !available ||
      !proof ||
      proof === 'denied' ||
      proof !== confirmation ||
      !context ||
      !saved ||
      !cited ||
      !client.current() ||
      source.check !== 'vuln' ||
      !saved.reply.hypotheses[paragraph - 1]?.citations.includes(source.findingId)
    ) {
      return;
    }

    request.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    const key = { paragraph, findingId: source.findingId, proof, transport, context, saved, client };
    const current = () => !signal.aborted && client.current() && read() === proof;
    const unsubscribe = subscribe(() => {
      if (read() !== proof) {
        controller.abort();
      }
    });
    signal.addEventListener('abort', unsubscribe, { once: true });
    setSelection({ ...key, result: { kind: 'loading' } });
    const deadline = window.setTimeout(() => {
      if (current()) {
        setSelection({ ...key, result: { kind: 'unavailable' } });
      }

      controller.abort();
    }, 45_000);
    try {
      // Report pages are pinned to the status snapshot, but do not themselves carry the summary reportVersion.
      const sameContext = async () =>
        contextFence(await client.context(status.scanId, signal)) === contextFence(context);

      if (!(await sameContext()) || !current()) {
        throw new Error('Unconfirmed summary');
      }

      const report = await loadSavedVulnerabilityReport(transport, status, signal);
      const row = report?.rows.find((item) => item.findingId === source.findingId);

      if (!current() || !row || !sameSummaryFinding(row, cited) || !(await sameContext())) {
        throw new Error('Unconfirmed citation');
      }

      if (current()) {
        setSelection({ ...key, result: { kind: 'ready', row } });
      }
    } catch {
      if (current()) {
        setSelection({ ...key, result: { kind: 'unavailable' } });
      }
    } finally {
      window.clearTimeout(deadline);
      unsubscribe();
      signal.removeEventListener('abort', unsubscribe);

      if (request.current === controller) {
        request.current = null;
      }
    }
  }

  return { available, active, check, close };
}
