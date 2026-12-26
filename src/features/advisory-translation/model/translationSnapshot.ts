import {
  TranslationError,
  type AdvisoryTranslationClient,
} from '@/shared/api/scans/advisoryTranslationClient';
import {
  matchesTranslationSource,
  translationContextFence,
  translationReadinessSchema,
  translationSourceVersion,
  type AdvisoryAssessment,
  type TranslationContext,
  type TranslationReadiness,
} from '@/shared/api/scans/advisoryTranslationContract';
import { sameChatBinding } from '@/shared/api/scans/llmChatContract';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import {
  allowAutomationDisclosure,
  ReportAutomationError,
  runReportMetadata,
} from '@/shared/api/scans/reportAutomation';

export type AdvisoryTranslationTarget = {
  findingId: string;
  vulnerabilityId: string;
  assessmentIndex: number;
  assessment: AdvisoryAssessment;
  client?: AdvisoryTranslationClient;
};

export type Snapshot = {
  context: TranslationContext;
  readiness: TranslationReadiness;
};

export function assertTranslationStillValid(after: Snapshot, expected: Snapshot) {
  if (
    !after.readiness.localReady ||
    translationContextFence(after.context) !== translationContextFence(expected.context)
  ) {
    throw new TranslationError('STALE');
  }
}

type SnapshotOptions = AdvisoryTranslationTarget & {
  status: ScanStatus | null;
  client: AdvisoryTranslationClient;
  allowed: boolean;
  current: () => boolean;
  panelId: string;
};

export function createSnapshotReader({
  status,
  client,
  findingId,
  assessmentIndex,
  assessment,
  vulnerabilityId,
  allowed,
  current,
  panelId,
}: SnapshotOptions) {
  const selection = { findingId, assessmentIndex };

  function readMetadata(signal: AbortSignal, refreshVersion?: number) {
    // An explicit refresh must not rejoin a cancelled read whose queue cleanup is still pending.
    const refresh = refreshVersion === undefined ? null : [panelId, refreshVersion];
    const key = JSON.stringify([
      'translation-metadata',
      status,
      selection,
      vulnerabilityId,
      assessment,
      refresh,
    ]);

    return runReportMetadata(key, signal, readSnapshot);
  }

  async function readSnapshot(signal: AbortSignal): Promise<Snapshot> {
    if (!status || !allowed || signal.aborted || !current()) {
      throw new TranslationError('STALE');
    }

    const [context, rawReadiness, sourceVersion] = await Promise.all([
      client.context(status.scanId, selection, signal),
      client.readiness(status.scanId, signal),
      translationSourceVersion(vulnerabilityId, assessment),
    ]);
    // Validate injected clients too: neither OpenAI nor legacy summary readiness grants translation.
    const readiness = translationReadinessSchema.parse(rawReadiness);

    if (
      context.scanId !== status.scanId ||
      context.findingId !== findingId ||
      context.assessmentIndex !== assessmentIndex ||
      (status.digest !== undefined && context.digest !== status.digest) ||
      (status.platform !== undefined && context.platform !== status.platform) ||
      context.sourceVersion !== sourceVersion ||
      !matchesTranslationSource(context, assessment) ||
      !sameChatBinding(readiness, context)
    ) {
      throw new TranslationError('STALE');
    }

    if (
      context.enabled &&
      (readiness.provider.status === 'unverified-profile' ||
        readiness.provider.model !== context.disclosure?.model ||
        readiness.provider.endpoint !== context.disclosure?.providers[0])
    ) {
      throw new TranslationError('STALE');
    }

    if (context.enabled && !allowAutomationDisclosure(context.disclosure, 'translation')) {
      throw new ReportAutomationError('DISCLOSURE');
    }

    return { context, readiness };
  }

  return { readMetadata, readSnapshot };
}
