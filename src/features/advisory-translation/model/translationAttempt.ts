import { REPORT_AUTOMATION_REVISION } from '@/shared/api/preferences/reportPreferences';
import { reportAutomationKey, runReportAutomation } from '@/shared/api/scans/reportAutomation';
import {
  TranslationError,
  type AdvisoryTranslationClient,
} from '@/shared/api/scans/advisoryTranslationClient';
import {
  matchesTranslationFields,
  translationContextFence,
  type TranslationIntent,
  type TranslationContext,
  type TranslationReply,
  type AdvisoryAssessment,
} from '@/shared/api/scans/advisoryTranslationContract';
import { assertTranslationStillValid, type Snapshot } from './translationSnapshot';

export type SavedTranslation = { reply: TranslationReply; fence: string };

function translationAttemptKey(context: TranslationContext) {
  return reportAutomationKey(
    'translation',
    REPORT_AUTOMATION_REVISION,
    JSON.stringify([
      context.scanId,
      context.digest,
      context.platform,
      context.reportVersion,
      context.policyVersion,
      context.findingId,
      context.assessmentIndex,
      context.sourceVersion,
      'ru',
    ]),
  );
}

type Attempt = {
  action: TranslationIntent;
  accepted: Snapshot;
  assessment: AdvisoryAssessment;
  client: AdvisoryTranslationClient;
  signal: AbortSignal;
  live: () => boolean;
  readSnapshot: (signal: AbortSignal) => Promise<Snapshot>;
  updateSnapshot: (snapshot: Snapshot) => void;
};

// A mutation already owns the queue slot. Its before/after reads must not enter the metadata queue.
async function translate({
  action,
  accepted,
  assessment,
  client,
  signal,
  live,
  readSnapshot,
  updateSnapshot,
}: Attempt) {
  const before = await readSnapshot(signal);

  if (!live()) {
    return;
  }

  updateSnapshot(before);

  if (translationContextFence(before.context) !== translationContextFence(accepted.context)) {
    throw new TranslationError('STALE');
  }

  if (!before.readiness.localReady || !before.context.enabled || !before.context.policyVersion) {
    throw new TranslationError('LLM_CONFIGURATION_UNAVAILABLE');
  }

  if (!live()) {
    throw new TranslationError('STALE');
  }

  const reply = await client.translate(
    before.context,
    { accepted: true, policyVersion: before.context.policyVersion },
    action,
    signal,
  );

  if (!live()) {
    return;
  }

  if (!matchesTranslationFields(reply, assessment)) {
    throw new TranslationError('INVALID');
  }

  const after = await readSnapshot(signal);

  if (!live()) {
    return;
  }

  updateSnapshot(after);
  assertTranslationStillValid(after, before);

  return reply;
}

export function runTranslationAttempt(attempt: Attempt): Promise<SavedTranslation> {
  const { accepted, signal, live, action } = attempt;

  return runReportAutomation(
    translationAttemptKey(accepted.context),
    signal,
    async () => {
      const reply = await translate(attempt);

      if (!live() || !reply) {
        throw new TranslationError('STALE');
      }

      return { reply, fence: translationContextFence(accepted.context) };
    },
    action === 'manual',
  );
}
