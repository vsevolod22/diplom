import type { ReportPreferences } from '@/shared/api/preferences/reportPreferences';
import {
  contextFence,
  SummaryError,
  type SummaryClient,
  type SummaryContext,
  type SummaryReply,
  type SummarySource,
} from '@/shared/api/scans/llmSummaryClient';
import { usageMatchesDisclosure, type LlmUsage } from '@/shared/api/scans/llmUsageClient';
import { runReportMetadata } from '@/shared/api/scans/reportAutomation';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import type { SavedSummaryEvidence } from './summarySourceEvidence';

export type SummaryOperation = 'lookup' | 'generation';
export type SummaryQuotaBlock = Extract<LlmUsage, { available: true }>;
export type SummaryResult = { sources: SummarySource[] } & (
  | ({ kind: 'saved' } & SavedSummaryEvidence)
  | { kind: 'generated'; reply: SummaryReply }
);

export type SummaryReport = {
  status: ScanStatus;
  transport: ScanTransport;
  client: SummaryClient;
};

export type SummarySession = SummaryReport & {
  preferences: ReportPreferences;
  current: () => boolean;
  onQuotaBlock: (usage: SummaryQuotaBlock | null) => void;
};

// Each operation has one deadline across all of its reads, including non-cooperative clients.
export function summaryDeadline(controller: AbortController, milliseconds: number) {
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, milliseconds);
  const stopped = new Promise<never>((_, reject) =>
    controller.signal.addEventListener(
      'abort',
      () => reject(new SummaryError(timedOut ? 'TIMEOUT' : 'ABORTED')),
      { once: true },
    ),
  );

  return {
    wait<T>(operation: Promise<T>) {
      return Promise.race([operation, stopped]);
    },
    close() {
      clearTimeout(timer);
      controller.abort();
    },
  };
}

export function readSummaryContext({ status, client }: SummaryReport, signal: AbortSignal) {
  return runReportMetadata(JSON.stringify(['summary-context', status]), signal, (sharedSignal) =>
    client.context(status.scanId, sharedSignal),
  );
}

export function checkSummaryContext(status: ScanStatus, next: SummaryContext) {
  if (next.scanId !== status.scanId || next.digest !== status.digest || next.platform !== status.platform) {
    throw new SummaryError('STALE');
  }

  if (next.unavailableReason === 'LLM_SUMMARY_UNSUPPORTED_REPORT') {
    throw new SummaryError(next.unavailableReason);
  }
}

export async function checkSummaryUsage(
  { status, client, current, onQuotaBlock }: SummarySession,
  usage: LlmUsage,
  accepted: SummaryContext,
  signal: AbortSignal,
  recheck = false,
) {
  onQuotaBlock(null);

  if (
    !usage.available ||
    !usage.integrationEnabled ||
    !usage.quotaEnabled ||
    usage.admission.status === 'unavailable' ||
    !usageMatchesDisclosure(usage, accepted.disclosure)
  ) {
    throw new SummaryError('LLM_QUOTA_UNAVAILABLE');
  }

  // Lifetime snapshots retain daily counters, but only their server-level reason governs exhaustion.
  const blocked =
    usage.reason === 'exhausted' ||
    usage.reason === 'policy_fault' ||
    (!usage.lifetimeBudget && (usage.user.exhausted || usage.scan.exhausted)) ||
    usage.admission.status === 'insufficient' ||
    usage.admission.status === 'policy_fault';

  if (blocked || recheck) {
    const after = await client.context(status.scanId, signal);
    checkSummaryContext(status, after);

    if (signal.aborted || !current() || contextFence(after) !== contextFence(accepted)) {
      throw new SummaryError('STALE');
    }
  }

  if (blocked) {
    onQuotaBlock(usage);
    throw new SummaryError('LLM_QUOTA_EXCEEDED');
  }
}
