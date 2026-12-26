import { REPORT_AUTOMATION_REVISION } from '@/shared/api/preferences/reportPreferences';
import {
  collectSummarySources,
  contextFence,
  SummaryError,
  verifiedSummarySources,
  type SummaryContext,
  type SummaryIntent,
} from '@/shared/api/scans/llmSummaryClient';
import { createUsageClient } from '@/shared/api/scans/llmUsageClient';
import {
  allowSummaryAutomation,
  ReportAutomationError,
  reportAutomationKey,
  runReportAutomation,
} from '@/shared/api/scans/reportAutomation';
import { checkSummaryContext, checkSummaryUsage, type SummarySession } from './summaryRequest';

type GenerationAttempt = {
  signal: AbortSignal;
  isLatest: () => boolean;
  automationCurrent: () => boolean;
  onPhase: (phase: 'context' | 'generation' | 'verification') => void;
  onContextChange: (context: SummaryContext) => void;
  onSubmit: () => void;
};

function summaryAttemptKey({ scanId, digest, platform, reportVersion, policyVersion }: SummaryContext) {
  return reportAutomationKey(
    'summary',
    REPORT_AUTOMATION_REVISION,
    JSON.stringify([scanId, digest, platform, reportVersion, policyVersion]),
  );
}

export function runSummaryGeneration(
  session: SummarySession,
  accepted: SummaryContext,
  intent: SummaryIntent,
  attempt: GenerationAttempt,
) {
  const { status, transport, client, current, preferences } = session;
  const { signal, isLatest, automationCurrent, onPhase, onContextChange, onSubmit } = attempt;

  function assertCurrent() {
    if (signal.aborted || !current() || !isLatest()) {
      throw new SummaryError('STALE');
    }
  }

  function checkGenerationContext(snapshot: SummaryContext) {
    checkSummaryContext(status, snapshot);

    if (contextFence(snapshot) !== contextFence(accepted)) {
      if (isLatest() && !signal.aborted) {
        onContextChange(snapshot);
      }

      throw new SummaryError('STALE');
    }

    assertCurrent();
  }

  // This task already owns the automation queue slot. Its reads must not enter the metadata queue.
  async function submitAndVerify() {
    onPhase('context');
    const before = await client.context(status.scanId, signal);
    checkGenerationContext(before);

    const usage = await createUsageClient().get(before, signal);
    assertCurrent();
    await checkSummaryUsage(session, usage, before, signal);

    if (!allowSummaryAutomation(preferences, before)) {
      throw new ReportAutomationError('DISCLOSURE');
    }

    if (signal.aborted || !automationCurrent() || !isLatest()) {
      throw new SummaryError('STALE');
    }

    onPhase('generation');
    onSubmit();
    const reply = await client.summary(before, signal, intent);
    assertCurrent();

    onPhase('verification');
    const sources = await collectSummarySources(transport, status, signal);
    const verified = verifiedSummarySources(reply, sources);
    assertCurrent();

    const after = await client.context(status.scanId, signal);
    checkGenerationContext(after);

    return { reply, sources: verified, fence: contextFence(before) };
  }

  return runReportAutomation(summaryAttemptKey(accepted), signal, submitAndVerify, intent === 'explicit');
}

// Cached and newly generated results both require a fresh context outside the automation queue.
export function checkSummaryPublication(
  { status, preferences }: SummarySession,
  accepted: SummaryContext,
  after: SummaryContext,
) {
  checkSummaryContext(status, after);

  if (contextFence(after) !== contextFence(accepted)) {
    throw new SummaryError('STALE');
  }

  if (!allowSummaryAutomation(preferences, after)) {
    throw new ReportAutomationError('DISCLOSURE');
  }
}
