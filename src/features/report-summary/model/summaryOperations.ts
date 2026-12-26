import {
  contextFence,
  isUnsupportedSummaryReport,
  SummaryError,
  type SummaryContext,
  type SummaryIntent,
} from '@/shared/api/scans/llmSummaryClient';
import { allowSummaryAutomation, reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import { checkSummaryPublication, runSummaryGeneration } from './summaryGeneration';
import { consentRenewalMessage, usageUnknown } from './summaryPresentation';
import { canReadSummary, readSavedSummary, readSummaryUsage, shouldRecoverSummary } from './summaryRecovery';
import {
  checkSummaryContext,
  checkSummaryUsage,
  readSummaryContext,
  type SummarySession,
} from './summaryRequest';
import type { useSummaryOutcome } from './useSummaryOutcome';
import type { useSummaryRequest } from './useSummaryRequest';

type Controls = {
  request: ReturnType<typeof useSummaryRequest>;
  outcome: ReturnType<typeof useSummaryOutcome>;
  getContext: () => SummaryContext | null;
  publishContext: (context: SummaryContext | null) => void;
  onRecovery: () => void;
};

// Each operation keeps the initiating render's settings. Only the accepted context and request
// generation are read again between steps, including after a lost response.
export function createSummaryOperations(
  session: SummarySession,
  { request, outcome, getContext, publishContext, onRecovery }: Controls,
) {
  const { status, client, preferences, current } = session;
  const { state } = outcome;
  const automationCurrent = (accepted = getContext()) =>
    client.current() &&
    reportPreferencesCurrent(preferences, 'summary') &&
    !!accepted &&
    allowSummaryAutomation(preferences, accepted);

  async function refresh(intent?: SummaryIntent, recoveringFailure = false) {
    if (request.busy() || !current()) {
      return;
    }

    const { signal, wait, isLatest, live, updatePhase, finish } = request.begin('lookup', recoveringFailure);
    let accepted: SummaryContext | null = null;
    let recovered = false;
    try {
      const next = await wait(readSummaryContext(session, signal));
      checkSummaryContext(status, next);

      if (!live()) {
        return;
      }

      const previous = getContext();

      if (previous && contextFence(next) !== contextFence(previous)) {
        outcome.clearResult();
      }

      publishContext(next);
      accepted = next;
      const existing = client.existing;

      if (existing && canReadSummary(status, next)) {
        // Reading an owner's previous result needs no autoSummary opt-in or attempt marker.
        onRecovery();
        const value = await wait(
          readSavedSummary(
            session,
            next,
            signal,
            (sharedSignal) => existing(next, sharedSignal),
            () => updatePhase('verification'),
          ),
        );

        if (!live()) {
          return;
        }

        recovered = outcome.acceptSaved(next, value);
      }

      if (!intent && !recovered && (state.quotaBlocked || usageUnknown(state.message))) {
        const usage = await wait(readSummaryUsage(status, next, signal));

        if (!live()) {
          return;
        }

        await wait(checkSummaryUsage(session, usage, next, signal, true));
      }
    } catch (error) {
      accepted = null;

      if (!isLatest() || !current()) {
        return;
      }

      outcome.setUnsupportedReport(isUnsupportedSummaryReport(error));
      publishContext(null);
      outcome.setResult(null);

      if (!recoveringFailure) {
        outcome.reportFailure(error, 'lookup');
      }
    } finally {
      finish();
    }

    if (
      accepted?.enabled &&
      !recovered &&
      isLatest() &&
      preferences.authorized &&
      preferences.autoSummary &&
      !allowSummaryAutomation(preferences, accepted)
    ) {
      outcome.setMessage(consentRenewalMessage(accepted));
    }

    if (
      intent &&
      !recovered &&
      accepted &&
      isLatest() &&
      allowSummaryAutomation(preferences, accepted) &&
      status.state === 'completed'
    ) {
      void generate(accepted, intent);
    }
  }

  async function generate(accepted: SummaryContext, intent: SummaryIntent) {
    if (
      state.unsupportedReport ||
      status.state !== 'completed' ||
      !accepted?.enabled ||
      !accepted.policyVersion ||
      !accepted.disclosure ||
      request.busy() ||
      !automationCurrent(accepted)
    ) {
      return;
    }

    const { signal, wait, isLatest, live, updatePhase, finish } = request.begin('generation');
    let postStarted = false;
    let recoverAfterFailure = false;
    try {
      const value = await wait(
        runSummaryGeneration(session, accepted, intent, {
          signal,
          isLatest,
          automationCurrent,
          onPhase: updatePhase,
          onContextChange: publishContext,
          onSubmit() {
            // The submission may save a result even if its response is lost.
            outcome.setMissingResultContext(null);
            postStarted = true;
          },
        }),
      );

      if (!live()) {
        return;
      }

      if (value.fence !== contextFence(accepted)) {
        throw new SummaryError('STALE');
      }

      updatePhase('verification');
      const after = await wait(readSummaryContext(session, signal));
      checkSummaryPublication(session, accepted, after);

      if (isLatest() && !signal.aborted && automationCurrent()) {
        outcome.setResult({ ...value, kind: 'generated' });
      }
    } catch (error) {
      if (isLatest() && current()) {
        outcome.setUnsupportedReport(isUnsupportedSummaryReport(error));
        outcome.reportFailure(error, 'generation', postStarted);
        recoverAfterFailure = postStarted && shouldRecoverSummary(session, accepted, error);
      }
    } finally {
      finish();
    }

    // A lost response can leave a completed result. This check never carries generation intent.
    if (recoverAfterFailure) {
      void refresh(undefined, true);
    }
  }

  return { refresh };
}
