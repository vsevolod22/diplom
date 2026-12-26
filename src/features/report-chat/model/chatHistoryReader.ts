import { allowsLegacyChat, ChatError, type ChatClient } from '@/shared/api/scans/llmChatClient';
import { chatContextFence, type ChatContext, type ChatReadiness } from '@/shared/api/scans/llmChatContract';
import { collectSummarySources, type SummarySource } from '@/shared/api/scans/llmSummaryClient';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import {
  invalidatesChatSnapshot,
  needsContextReadiness,
  policyFence,
  readinessMatchesContext,
} from './chatContext';
import { chatSnapshotContentError, type ChatSnapshot } from './chatSnapshot';

export type VerifiedChatSources = { fence: string; sources: SummarySource[] };
export type SnapshotInvalidation = 'unknown-readiness' | 'changed';

type HistoryReaderOptions = {
  client: Pick<ChatClient, 'readiness' | 'context' | 'history' | 'usage'>;
  status: ScanStatus;
  transport?: ScanTransport;
  loadSources?: (signal: AbortSignal) => Promise<SummarySource[]>;
  verifiedSources: { current: VerifiedChatSources | null };
  current: () => boolean;
};

type HistoryUpdates = {
  readiness: (value: ChatReadiness | null) => void;
  discard: (reason: SnapshotInvalidation) => void;
  accept: (snapshot: ChatSnapshot) => void;
};

function unavailableUsage(error: unknown) {
  if (
    error instanceof ChatError &&
    ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'ABORTED', 'TIMEOUT'].includes(error.code)
  ) {
    throw error;
  }

  return null;
}

export function createChatHistoryReader({
  client,
  status,
  transport,
  loadSources,
  verifiedSources,
  current,
}: HistoryReaderOptions) {
  const publicReport = status.profile === PUBLIC_IMAGE_PROFILE;

  function checkReport(value: ChatContext | ChatReadiness) {
    if (
      value.scanId !== status.scanId ||
      value.digest !== status.digest ||
      value.platform !== status.platform
    ) {
      throw new ChatError('STALE');
    }
  }

  function checkStatus(context: ChatContext) {
    checkReport(context);

    if (
      publicReport &&
      (context.findingCount === undefined ||
        context.identifierCounts?.cve !== status.identifierCounts?.cve ||
        context.identifierCounts?.debianTemp !== status.identifierCounts?.debianTemp ||
        (context.identifierCounts?.debianDla ?? 0) !== (status.identifierCounts?.debianDla ?? 0))
    ) {
      throw new ChatError('STALE');
    }
  }

  function checkBeforeMutation(before: ChatContext, accepted: ChatContext, signal: AbortSignal) {
    checkStatus(before);

    if (chatContextFence(before) !== chatContextFence(accepted) || signal.aborted || !current()) {
      throw new ChatError('STALE');
    }
  }

  async function readReadiness(signal: AbortSignal) {
    try {
      const value = await client.readiness(status.scanId, signal);
      checkReport(value);

      return value;
    } catch (error) {
      if (
        error instanceof ChatError &&
        ['SESSION', 'ACCESS', 'REPORT_UNAVAILABLE', 'STALE', 'ABORTED'].includes(error.code)
      ) {
        throw error;
      }

      if (signal.aborted) {
        throw error;
      }

      // Unknown readiness can still allow a history read, never generation.
      return null;
    }
  }

  function readSources(context: ChatContext, signal: AbortSignal) {
    if (verifiedSources.current?.fence === policyFence(context)) {
      return Promise.resolve(verifiedSources.current.sources);
    }

    if (loadSources) {
      return loadSources(signal);
    }

    return transport
      ? collectSummarySources(transport, status, signal)
      : Promise.reject(new ChatError('REPORT_UNAVAILABLE'));
  }

  async function readSnapshot(
    signal: AbortSignal,
    observeContext?: (context: ChatContext) => void,
  ): Promise<ChatSnapshot> {
    const context = await client.context(status.scanId, signal);
    checkStatus(context);
    observeContext?.(context);
    const [history, usage, sources] = await Promise.all([
      client.history(context, signal),
      client.usage(context, signal).catch(unavailableUsage),
      readSources(context, signal),
    ]);
    const contentError = chatSnapshotContentError(context, history, sources, publicReport);

    if (contentError) {
      throw new ChatError(contentError);
    }

    const after = await client.context(status.scanId, signal);
    observeContext?.(after);

    if (chatContextFence(after) !== chatContextFence(context)) {
      throw new ChatError('STALE');
    }

    // Reuse scanner pages only after both context reads agree in the current scope.
    if (!signal.aborted && current()) {
      verifiedSources.current = { fence: policyFence(context), sources };
    }

    return { context, history, usage, sources };
  }

  async function synchronize(signal: AbortSignal, previous: ChatSnapshot | null, updates: HistoryUpdates) {
    // Public reports can expose setup diagnostics even when history is unavailable.
    let ready = publicReport ? await readReadiness(signal) : null;
    updates.readiness(ready);

    if (publicReport && !ready) {
      updates.discard('unknown-readiness');
    } else if (publicReport && ready && previous && !readinessMatchesContext(ready, previous.context)) {
      updates.discard('changed');
    }

    const next = await readSnapshot(signal, (context) => {
      if (previous && invalidatesChatSnapshot(previous.context, context)) {
        updates.discard('changed');
      }
    });

    if (!publicReport && needsContextReadiness(publicReport, next.context)) {
      ready = await readReadiness(signal);
      updates.readiness(ready);
    }

    if (ready && !readinessMatchesContext(ready, next.context)) {
      updates.readiness(null);

      if (next.context.requiresSavedConsent === true || allowsLegacyChat()) {
        throw new ChatError('STALE');
      }
    }

    updates.accept(next);
  }

  return { publicReport, readReadiness, readSnapshot, synchronize, checkBeforeMutation };
}
