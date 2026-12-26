import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { reportChoices, type ReportOption } from './reportOptions';
import {
  chooseReport,
  swapReports,
  reportSummary,
  resolveReportSelection,
  type ReportIndex,
  type ReportSide,
  type ReportSummary,
  type Selection,
} from './reportSelection';
import { useComparisonRequest } from './useComparisonRequest';
import type { useComparisonVisit } from './useComparisonVisit';

export type SelectionProps = {
  initialSelection: Selection;
  visit: Pick<
    ReturnType<typeof useComparisonVisit>,
    'previousVisit' | 'fromReport' | 'rememberVisit' | 'confirmSelection' | 'transport'
  >;
  singleReadyReport: boolean;
  reportOptions: ReportOption[];
  summaries: ReportIndex;
};

function useSingleReportWarning(needsAnotherReport: boolean) {
  const singleReportToastShown = useRef(false);
  useEffect(() => {
    if (!needsAnotherReport || singleReportToastShown.current) {
      return;
    }

    singleReportToastShown.current = true;
    const id = toast.warning('Для сравнения нужна ещё одна завершённая проверка.', {
      id: 'github-compare-single-report',
      closeButton: true,
    });

    return () => {
      toast.dismiss(id);
    };
  }, [needsAnotherReport]);
}

export function useReportPair({
  initialSelection,
  visit: { previousVisit, fromReport, rememberVisit, confirmSelection, transport },
  singleReadyReport,
  reportOptions,
  summaries,
}: SelectionProps) {
  const [draft, setDraft] = useState<Selection | null>(previousVisit?.selection ?? null);
  const [filter, setFilter] = useState(previousVisit?.filter ?? '');
  const [restoreResult] = useState(previousVisit?.confirmed === true);
  const [verifiedSummaries, setVerifiedSummaries] = useState<ReportSummary[]>(
    previousVisit?.selectedReports ?? [],
  );
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const selection = draft ?? initialSelection;
  const pinnedReports = fromReport ? [fromReport, ...verifiedSummaries] : verifiedSummaries;
  const pair = resolveReportSelection(selection, pinnedReports, summaries, singleReadyReport);
  const { baseline, candidate } = pair;
  const { changePair, submit, submitButton, pending, ready, error, retry } = useComparisonRequest({
    selection,
    pair,
    restoreResult,
    transport,
    setDraft,
    confirmSelection,
    setVerifiedSummaries,
  });
  useLayoutEffect(() => {
    if (!draft && !filter && !previousVisit) {
      return;
    }

    rememberVisit({
      selection,
      selectedReports: [baseline, candidate].flatMap((scan) => (scan ? [reportSummary(scan)] : [])),
      filter,
      confirmed: Boolean(ready),
    });
  }, [baseline, candidate, draft, filter, previousVisit, ready, rememberVisit, selection]);
  useSingleReportWarning(pair.needsAnotherReport);
  useLayoutEffect(() => {
    const button = submitButton.current;

    if (!ready || !button) {
      return;
    }

    const doc = button.ownerDocument;

    if (doc.activeElement === button && doc.hasFocus()) {
      resultHeading.current?.focus();
    }
  }, [ready, submitButton]);

  const choices = reportChoices(reportOptions, verifiedSummaries, selection, filter, singleReadyReport);
  useErrorToast(
    error ?? (selection.invalidLink ? 'Неверная ссылка на отчёт.' : null),
    retry ? () => submitButton.current?.click() : undefined,
  );

  return {
    pair,
    selection,
    choices,
    filter,
    setFilter,
    choose: (side: ReportSide, scanId: string) => changePair(chooseReport(selection, side, scanId)),
    swap: () => changePair(swapReports(selection)),
    submit,
    submitButton,
    pending,
    ready,
    error,
    resultHeading,
  };
}
