import {
  contextFence,
  matchesSummaryTuple,
  SummaryError,
  type SummaryContext,
  type SummaryReply,
} from '@/shared/api/scans/llmSummaryClient';
import { createUsageClient } from '@/shared/api/scans/llmUsageClient';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { runReportMetadata } from '@/shared/api/scans/reportAutomation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { checkSummaryContext, type SummaryReport } from './summaryRequest';
import { collectSavedSummarySources } from './summarySourceEvidence';

export function canReadSummary(status: ScanStatus, context: SummaryContext | null) {
  // Explicit capability includes compatible legacy reports; older contexts use the profile fallback.
  return (
    !!context &&
    status.state === 'completed' &&
    (context.summaryResultRead ?? status.profile === PUBLIC_IMAGE_PROFILE)
  );
}

export function shouldRecoverSummary(
  { client, status }: SummaryReport,
  accepted: SummaryContext,
  error: unknown,
) {
  return (
    !!client.existing &&
    canReadSummary(status, accepted) &&
    (error instanceof TypeError ||
      (error instanceof SummaryError &&
        ['TIMEOUT', 'LLM_REQUEST_ABORTED', 'LLM_PROVIDER_TIMEOUT', 'LLM_HISTORY_CONFLICT'].includes(
          error.code,
        )))
  );
}

export function readSavedSummary(
  { status, client, transport }: SummaryReport,
  context: SummaryContext,
  signal: AbortSignal,
  read: (sharedSignal: AbortSignal) => Promise<SummaryReply | null>,
  onVerification: () => void,
) {
  const key = JSON.stringify(['summary-recovery', status, contextFence(context)]);

  // The scheduler owns this signal. Unmounting one subscriber need not cancel another one's read.
  return runReportMetadata(key, signal, async (sharedSignal) => {
    const reply = await read(sharedSignal);

    if (sharedSignal.aborted || !client.current()) {
      throw new SummaryError('STALE');
    }

    if (reply === null) {
      return null;
    }

    if (!reply || !matchesSummaryTuple(reply, context)) {
      throw new SummaryError('STALE');
    }

    onVerification();
    const evidence = await collectSavedSummarySources(transport, status, reply, sharedSignal);

    if (sharedSignal.aborted || !client.current()) {
      throw new SummaryError('STALE');
    }

    const after = await client.context(status.scanId, sharedSignal);
    checkSummaryContext(status, after);

    if (contextFence(after) !== contextFence(context) || sharedSignal.aborted || !client.current()) {
      throw new SummaryError('STALE');
    }

    return { reply, ...evidence };
  });
}

export function readSummaryUsage(status: ScanStatus, context: SummaryContext, signal: AbortSignal) {
  const key = JSON.stringify(['summary-usage', status, contextFence(context)]);

  return runReportMetadata(key, signal, (sharedSignal) => createUsageClient().get(context, sharedSignal));
}
