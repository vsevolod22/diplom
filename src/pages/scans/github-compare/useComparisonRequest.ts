import { useEffect, useRef, useState } from 'react';
import type { GitHubScanTransport } from '@/shared/api/scans/githubScanTransport';
import { loadGitHubComparison, type GitHubReportPair } from './githubComparison';
import { requestMessage, temporaryReadFailure } from './comparisonErrors';
import {
  commitMismatchMessage,
  reportSummary,
  type Selection,
  type ReportSummary,
  type resolveReportSelection,
} from './reportSelection';

type RequestState =
  | { status: 'loading'; reports: GitHubReportPair | null }
  | { status: 'ready'; reports: GitHubReportPair }
  | { status: 'error'; message: string; retry: boolean; reports: GitHubReportPair | null };

type RequestOptions = {
  selection: Selection;
  pair: ReturnType<typeof resolveReportSelection>;
  restoreResult: boolean;
  transport: GitHubScanTransport;
  setDraft: (selection: Selection) => void;
  confirmSelection: (selection: Selection) => void;
  setVerifiedSummaries: (reports: ReportSummary[]) => void;
};

export function useComparisonRequest({
  selection,
  pair,
  restoreResult,
  transport,
  setDraft,
  confirmSelection,
  setVerifiedSummaries,
}: RequestOptions) {
  const { baseline, candidate, choiceError, identityError, incomplete } = pair;
  const [comparison, setComparison] = useState<RequestState | null>(null);
  const operation = useRef<AbortController | null>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Re-read both reports on Back: neither the data nor access rights are cached in the visit.
    let active = true;

    if (restoreResult) {
      queueMicrotask(() => {
        if (active && !submitButton.current?.disabled) {
          submitButton.current?.form?.requestSubmit();
        }
      });
    }

    return () => {
      active = false;
      operation.current?.abort();
    };
  }, [restoreResult]);

  const pending = comparison?.status === 'loading';
  const ready = choiceError ? null : (comparison?.reports ?? null);

  if (identityError && comparison?.status === 'ready') {
    // History may only show the target of a linked report after loading more pages.
    setComparison({
      status: 'error',
      message: commitMismatchMessage,
      retry: false,
      reports: null,
    });
  }

  function changePair(next: Selection) {
    operation.current?.abort();
    operation.current = null;
    setComparison(null);
    setDraft(next);
  }

  async function submit() {
    if (incomplete || choiceError || pending || operation.current || !transport.isCurrent()) {
      return;
    }

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setDraft(selection);
    setComparison({ status: 'loading', reports: ready });
    try {
      const reports = await loadGitHubComparison(
        transport,
        { scanId: selection.baseline, commitUrl: baseline?.commitUrl },
        { scanId: selection.candidate, commitUrl: candidate?.commitUrl },
        controller.signal,
      );

      if (current()) {
        confirmSelection(selection);
        setVerifiedSummaries([reportSummary(reports.baseline), reportSummary(reports.candidate)]);
        setComparison({ status: 'ready', reports });
      }
    } catch (error) {
      if (current()) {
        const retry = temporaryReadFailure(error);
        setComparison({
          status: 'error',
          reports: retry ? ready : null,
          retry,
          message: requestMessage(
            error,
            ready && retry ? 'Не удалось обновить сравнение.' : 'Не удалось загрузить отчёты.',
          ),
        });
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null;
      }

      controller.abort();
    }
  }

  const error = comparison?.status === 'error' ? comparison.message : null;

  return {
    changePair,
    submit,
    submitButton,
    pending,
    ready,
    error,
    retry: comparison?.status === 'error' && comparison.retry,
  };
}
