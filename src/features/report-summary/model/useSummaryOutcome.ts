import { useState } from 'react';
import { SummaryError, type SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import { summaryFailure, type SummaryMessage, type SummaryPostFailure } from './summaryPresentation';
import type { readSavedSummary } from './summaryRecovery';
import type { SummaryOperation, SummaryQuotaBlock, SummaryResult } from './summaryRequest';

export function useSummaryOutcome(context: SummaryContext | null, pending: boolean) {
  const [message, setMessage] = useState<SummaryMessage>('');
  const [postFailure, setPostFailure] = useState<SummaryPostFailure | null>(null);
  const [quotaBlock, setQuotaBlock] = useState<SummaryQuotaBlock | null>(null);
  const [unsupportedReport, setUnsupportedReport] = useState(false);
  const [missingResultContext, setMissingResultContext] = useState<SummaryContext | null>(null);
  const missingResult = missingResultContext !== null && missingResultContext === context;
  const [result, setResult] = useState<SummaryResult | null>(null);
  const ready = pending ? null : result;

  function clearResult() {
    setResult(null);
    setPostFailure(null);
    setQuotaBlock(null);
  }

  function prepare(kind: SummaryOperation, recoveringFailure: boolean) {
    if (kind === 'generation') {
      clearResult();
      setMessage('');

      return;
    }

    setMissingResultContext(null);

    // A passive check after a lost response must preserve the original error until a result is found.
    if (!recoveringFailure) {
      setMessage('');
    }

    setQuotaBlock(null);
    setUnsupportedReport(false);
  }

  // Only a verified hit suppresses generation in the current lookup, before React renders again.
  function acceptSaved(next: SummaryContext, value: Awaited<ReturnType<typeof readSavedSummary>>) {
    if (value === null) {
      setMissingResultContext(next);

      return false;
    }

    setResult({ ...value, kind: 'saved' });
    setQuotaBlock(null);
    setMessage('');

    return true;
  }

  function reportFailure(error: unknown, kind: SummaryOperation, postStarted = false) {
    const diagnostic = kind === 'generation' && error instanceof SummaryError ? error.diagnostic : undefined;
    setPostFailure(postStarted || diagnostic ? { diagnostic } : null);
    setMessage(summaryFailure(error, kind));
  }

  return {
    state: { result, message, unsupportedReport, missingResult, quotaBlocked: !!quotaBlock },
    postFailure,
    resultReady: !!ready,
    savedResult: ready?.kind === 'saved' ? ready : null,
    prepare,
    clearResult,
    acceptSaved,
    reportFailure,
    setResult,
    setMessage,
    setQuotaBlock,
    setUnsupportedReport,
    setMissingResultContext,
  };
}
