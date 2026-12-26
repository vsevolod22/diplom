import type { ReactNode, RefObject } from 'react';
import { hashKey } from '@tanstack/react-query';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import type { Attempt } from '../../model/reportPageSnapshot';
import { ReportPageNavigation } from '../ReportPageNavigation/ReportPageNavigation';
import { pageTargets } from './pageTargets';
import { ReportPageStatus } from './ReportPageStatus/ReportPageStatus';
import { usePageFeedback } from './usePageFeedback';
import { useReportPage, type ReportPageSource } from './useReportPage';

type Props<T> = ReportPageSource<T> & {
  label: string;
  waiting: string;
  controls?: (pending: boolean) => ReactNode;
  pageStart?: RefObject<HTMLElement | null>;
  children: (data: T) => ReactNode;
};

export function CursorReportPager<T>(props: Props<T>) {
  // A new scope/status identity destroys confirmed data, cursor history and pending work.
  return (
    <PagerSession
      key={JSON.stringify([props.reportKey, hashKey(props.queryKey ?? [props.reportKey])])}
      {...props}
    />
  );
}

function PagerSession<T>(props: Props<T>) {
  const { label, enabled, waiting, controls, children, numberedPageSize } = props;
  const reader = useReportPage(props);
  const { snapshot, page, historyInvalid, pending, denied, attempt, fetchPage } = reader;
  const feedback = usePageFeedback(props, reader);
  const targets = pageTargets(page, numberedPageSize, historyInvalid);
  const blocked = historyInvalid || denied;

  function visit(target: Attempt | null) {
    if (target) {
      void fetchPage(target);
    }
  }

  function navigation(position: 'top' | 'bottom') {
    if (!targets) {
      return null;
    }

    const common = { label, position, pending, blocked };

    if (targets.mode === 'numbered') {
      return (
        <ReportPageNavigation
          {...common}
          mode="numbered"
          pageIndex={targets.pageIndex}
          pageCount={targets.pageCount}
          onGoToPage={(index) => {
            if (!pending && !blocked) {
              visit(targets.at(index));
            }
          }}
        />
      );
    }

    function move(trigger: HTMLButtonElement, target: Attempt | null) {
      feedback.trackTrigger(position, trigger);
      visit(target);
    }

    return (
      <ReportPageNavigation
        {...common}
        mode="cursor"
        canGoBack={!!targets.previous}
        canGoForward={!!targets.next}
        onPrevious={(trigger) => move(trigger, targets.previous)}
        onNext={(trigger) => move(trigger, targets.next)}
      />
    );
  }

  return (
    <div className="scan-report-pages" aria-busy={pending}>
      {controls?.(pending)}
      {!enabled ? (
        <p>{waiting}</p>
      ) : (
        <>
          <ReportPageStatus
            statusRef={feedback.pageStatus}
            label={label}
            page={page}
            uncheckedStatus={feedback.uncheckedStatus}
            showPrevious={feedback.showPrevious}
            pending={pending}
          />
          {feedback.showRetry ? (
            <div className="scan-report-pages__recovery">
              <GuardedButton
                ref={feedback.retryRef}
                aria-disabled={pending || undefined}
                onClick={() => void fetchPage(attempt)}
                aria-label={`Повторить загрузку ${label}`}
              >
                Повторить загрузку
              </GuardedButton>
            </div>
          ) : null}
          {navigation('top')}
          {snapshot && !denied ? children(snapshot.data) : null}
          {navigation('bottom')}
        </>
      )}
    </div>
  );
}
